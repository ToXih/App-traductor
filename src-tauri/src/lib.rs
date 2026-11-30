mod translator;

use translator::{translate_text, TranslationRequest, TranslationResponse};

#[tauri::command]
async fn translate(request: TranslationRequest) -> Result<TranslationResponse, String> {
    translate_text(request).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![translate])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
