import base64
import binascii
import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request

MAX_REQUEST_BYTES = 12 * 1024 * 1024


def process_agent_payload(payload):
    if not isinstance(payload, dict):
        return 400, {"error": "شكل بيانات الطلب غير صحيح."}

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        if os.environ.get("VERCEL"):
            return 503, {
                "error": "إعداد GEMINI_API_KEY ناقص في Environment Variables على Vercel؛ أضفه ثم أعد النشر."
            }
        return 503, {
            "error": "المفتاح المحلي غير مضبوط. أضف GEMINI_API_KEY إلى بيئة التشغيل أو إلى .env.local."
        }

    try:
        messages = payload.get("messages")
        audio = payload.get("audio")
        has_audio = isinstance(audio, dict) and bool(audio.get("data"))
        response_mime_type = payload.get("responseMimeType")
        if not isinstance(messages, list) or not 2 <= len(messages) <= 12:
            raise ValueError("سياق المحادثة غير مكتمل.")
        if response_mime_type not in (None, "application/json"):
            raise ValueError("صيغة الرد المطلوبة غير مدعومة.")
        if any(not isinstance(message, dict) for message in messages):
            raise ValueError("صيغة الرسائل غير صحيحة.")
        if sum(len(str(message.get("content", ""))) for message in messages) > 40000:
            raise ValueError("المحادثة طويلة جدًا. ابدأ محادثة جديدة.")

        system_message = next(
            (message for message in messages if message.get("role") == "system"),
            None,
        )
        if not system_message:
            raise ValueError("تعليمات المساعد غير موجودة.")

        contents = [
            {
                "role": "model" if message.get("role") == "assistant" else "user",
                "parts": [{"text": str(message.get("content", ""))[:10000]}],
            }
            for message in messages
            if message.get("role") in ("user", "assistant")
        ]
        if not contents or contents[-1]["role"] != "user":
            raise ValueError("سياق المحادثة غير مكتمل.")

        if has_audio:
            audio_data = audio.get("data", "")
            audio_mime = str(audio.get("mimeType", "audio/webm"))
            if not isinstance(audio_data, str) or len(audio_data) > MAX_REQUEST_BYTES:
                raise ValueError("حجم التسجيل الصوتي أكبر من المسموح.")
            if not audio_mime.startswith("audio/"):
                raise ValueError("صيغة الملف الصوتي غير مدعومة.")
            try:
                base64.b64decode(audio_data, validate=True)
            except (binascii.Error, ValueError):
                raise ValueError("بيانات التسجيل الصوتي غير صالحة.")
            contents[-1]["parts"].append({
                "inlineData": {"mimeType": audio_mime, "data": audio_data}
            })

        system_text = str(system_message.get("content", ""))[:12000]
        if payload.get("transcribeOnly") and has_audio:
            system_text = (
                "Transcribe the attached speech verbatim in its original language. "
                "Return only the recognized words, with no answer, explanation, or translation."
            )

        generation_config = {
            "temperature": 0.2 if payload.get("transcribeOnly") or response_mime_type else 0.85,
            "topP": 0.92,
            "maxOutputTokens": 4096 if response_mime_type else 1400,
        }
        if response_mime_type:
            generation_config["responseMimeType"] = response_mime_type

        request_body = json.dumps({
            "systemInstruction": {"parts": [{"text": system_text}]},
            "contents": contents,
            "generationConfig": generation_config,
        }).encode("utf-8")
    except (json.JSONDecodeError, ValueError) as error:
        return 400, {"error": str(error)}

    configured_model = os.environ.get("GEMINI_MODEL", "").strip()
    if not configured_model or configured_model == "gemini-2.5-flash":
        configured_model = "gemini-3.5-flash-lite"
    models = list(dict.fromkeys([
        configured_model,
        "gemini-3.8-flash",
        "gemini-3.6-flash",
    ]))
    try:
        total_timeout = float(os.environ.get(
            "GEMINI_TIMEOUT_SECONDS",
            "48" if os.environ.get("VERCEL") else "105",
        ))
    except ValueError:
        total_timeout = 48 if os.environ.get("VERCEL") else 105
    deadline = time.monotonic() + max(1, total_timeout)

    data = None
    last_status = None
    last_detail = ""
    for model in models:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            break
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            + urllib.parse.quote(model)
            + ":generateContent?key="
            + urllib.parse.quote(api_key)
        )
        request = urllib.request.Request(
            url,
            data=request_body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=remaining) as response:
                data = json.loads(response.read().decode("utf-8"))
            break
        except urllib.error.HTTPError as error:
            last_status = error.code
            try:
                error_body = json.loads(error.read().decode("utf-8", errors="replace"))
                last_detail = error_body.get("error", {}).get("message", "")
            except (json.JSONDecodeError, UnicodeDecodeError):
                last_detail = ""
            if error.code not in (404, 429, 500, 502, 503):
                break
        except (urllib.error.URLError, TimeoutError) as error:
            last_status = 503
            last_detail = str(error)
        except json.JSONDecodeError:
            last_status = 502
            last_detail = "رد Gemini ببيانات غير صالحة."

    if data is None:
        if last_status == 429:
            return 429, {"error": "وصلت خدمة Gemini للحد المؤقت. جرّب بعد قليل."}
        if last_status in (400, 401, 403):
            return 502, {
                "error": "Gemini رفض الطلب أو المفتاح: " + (last_detail or "راجع إعدادات المفتاح.")
            }
        if last_status == 503:
            return 503, {"error": "خدمة Gemini لا تستجيب الآن. حاول مرة أخرى بعد قليل."}
        return 502, {
            "error": "لم ينجح أي موديل Gemini متاح." +
            ((" " + last_detail) if last_detail else "")
        }

    candidates = data.get("candidates") or []
    parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
    text = "".join(part.get("text", "") for part in parts if isinstance(part, dict)).strip()
    if not text:
        return 502, {"error": "لم يُرجع Gemini إجابة."}
    return 200, {"response": text}
