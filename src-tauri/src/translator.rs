use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "lowercase")]
pub enum TranslationProvider {
    DeepL,
    Gemini,
    OpenAI,
    MyMemory,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TranslationRequest {
    pub text: String,
    pub source_lang: String, // "es", "en", "zh" o "auto"
    pub target_lang: String, // "es", "en", "zh"
    pub provider: Option<TranslationProvider>,
    pub api_key: Option<String>,
    pub context: Option<String>, // Contexto laboral / reunión (útil para IA)
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TranslationResponse {
    pub original_text: String,
    pub translated_text: String,
    pub detected_lang: Option<String>,
    pub provider_used: String,
}

// Punto de entrada principal
pub async fn translate_text(req: TranslationRequest) -> Result<TranslationResponse, String> {
    if req.text.trim().is_empty() {
        return Ok(TranslationResponse {
            original_text: req.text,
            translated_text: String::new(),
            detected_lang: None,
            provider_used: "none".to_string(),
        });
    }

    let provider = req.provider.clone().unwrap_or(TranslationProvider::MyMemory);

    match provider {
        TranslationProvider::Gemini => translate_with_gemini(&req).await,
        TranslationProvider::DeepL => translate_with_deepl(&req).await,
        TranslationProvider::OpenAI => translate_with_openai(&req).await,
        TranslationProvider::MyMemory => translate_with_mymemory(&req).await,
    }
}

// 1. Traducción asistida por IA con Gemini
async fn translate_with_gemini(req: &TranslationRequest) -> Result<TranslationResponse, String> {
    let api_key = req.api_key.as_ref().ok_or("Se requiere una API Key de Gemini")?;

    let prompt = format!(
        "Eres un traductor profesional para entornos laborales y reuniones de negocios. \
        Traduce el siguiente texto de idioma {} a idioma {}. \
        Contexto adicional: {}. \
        IMPORTANTE: Devuelve ÚNICAMENTE la traducción directa, sin explicaciones ni comillas.\n\nTexto:\n{}",
        req.source_lang,
        req.target_lang,
        req.context.as_deref().unwrap_or("Reunión de trabajo / entorno profesional"),
        req.text
    );

    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={}",
        api_key
    );

    let body = serde_json::json!({
        "contents": [{
            "parts": [{ "text": prompt }]
        }],
        "generationConfig": {
            "temperature": 0.2
        }
    });

    let client = reqwest::Client::new();
    let resp = client.post(&url).json(&body).send().await.map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("Error en Gemini API: {}", resp.status()));
    }

    let json_resp: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let translated = json_resp["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string();

    Ok(TranslationResponse {
        original_text: req.text.clone(),
        translated_text: translated,
        detected_lang: Some(req.source_lang.clone()),
        provider_used: "Gemini IA".to_string(),
    })
}

// 2. Traducción con DeepL API
async fn translate_with_deepl(req: &TranslationRequest) -> Result<TranslationResponse, String> {
    let api_key = req.api_key.as_ref().ok_or("Se requiere una Auth Key de DeepL")?;
    let is_free = api_key.ends_with(":fx");
    let base_url = if is_free {
        "https://api-free.deepl.com/v2/translate"
    } else {
        "https://api.deepl.com/v2/translate"
    };

    let target_lang = match req.target_lang.as_str() {
        "en" => "EN-US",
        "zh" => "ZH",
        "es" => "ES",
        other => other,
    };

    let client = reqwest::Client::new();
    let resp = client
        .post(base_url)
        .header("Authorization", format!("DeepL-Auth-Key {}", api_key))
        .form(&[
            ("text", req.text.as_str()),
            ("target_lang", target_lang),
        ])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("Error en DeepL API: {}", resp.status()));
    }

    let json_resp: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let translated = json_resp["translations"][0]["text"]
        .as_str()
        .unwrap_or("")
        .to_string();

    Ok(TranslationResponse {
        original_text: req.text.clone(),
        translated_text: translated,
        detected_lang: Some(req.source_lang.clone()),
        provider_used: "DeepL".to_string(),
    })
}

// 3. Traducción con OpenAI GPT
async fn translate_with_openai(req: &TranslationRequest) -> Result<TranslationResponse, String> {
    let api_key = req.api_key.as_ref().ok_or("Se requiere una API Key de OpenAI")?;

    let system_instruction = "Eres un traductor simultáneo y profesional en reuniones de negocios. Traduce con fidelidad al tono corporativo, respondiendo exclusivamente con el texto traducido.";
    let user_content = format!(
        "Traduce de {} a {}:\n{}",
        req.source_lang, req.target_lang, req.text
    );

    let body = serde_json::json!({
        "model": "gpt-4o-mini",
        "messages": [
            { "role": "system", "content": system_instruction },
            { "role": "user", "content": user_content }
        ],
        "temperature": 0.2
    });

    let client = reqwest::Client::new();
    let resp = client
        .post("https://api.openai.com/v1/chat/completions")
        .header("Authorization", format!("Bearer {}", api_key))
        .json(&body)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("Error en OpenAI API: {}", resp.status()));
    }

    let json_resp: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let translated = json_resp["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string();

    Ok(TranslationResponse {
        original_text: req.text.clone(),
        translated_text: translated,
        detected_lang: Some(req.source_lang.clone()),
        provider_used: "OpenAI GPT".to_string(),
    })
}

// 4. Proveedor MyMemory (fallback gratuito sin key)
async fn translate_with_mymemory(req: &TranslationRequest) -> Result<TranslationResponse, String> {
    let url = format!(
        "https://api.mymemory.translated.net/get?q={}&langpair={}|{}",
        urlencoding::encode(&req.text),
        req.source_lang,
        req.target_lang
    );

    let client = reqwest::Client::new();
    let resp = client
        .get(&url)
        .header("User-Agent", "AppTraductorRust/1.0")
        .send()
        .await
        .map_err(|e| e.to_string())?;

    let json_resp: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let translated = json_resp["responseData"]["translatedText"]
        .as_str()
        .unwrap_or("")
        .to_string();

    Ok(TranslationResponse {
        original_text: req.text.clone(),
        translated_text: translated,
        detected_lang: Some(req.source_lang.clone()),
        provider_used: "MyMemory (Gratuito)".to_string(),
    })
}
