// 原生控制台仅管理本机服务、路径及网络；浏览器与手机不会加载此特权桥接。
mod config;
mod library;
mod runtime;

use config::Settings;
use serde_json::{json, Value};
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Emitter, Manager,
};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

#[derive(Default)]
struct Control {
    runtime: Option<runtime::Runtime>,
    last_error: Option<String>,
    starting: bool,
    maintaining_library: bool,
    // 常规停止在等已领取的步骤保存；子进程随后自行退出。
    draining: bool,
    // 等候结束后退出应用。
    quit_pending: bool,
    progress: Arc<Mutex<Value>>,
}
#[derive(Clone, Default)]
struct DesktopState(Arc<Mutex<Control>>);

async fn blocking<T: Send + 'static>(
    operation: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(operation)
        .await
        .map_err(|_| "桌面操作未完成，请重试。".to_string())?
}
fn resource_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    if cfg!(debug_assertions) {
        return Ok(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../desktop/resources/runtime"));
    }
    Ok(app
        .path()
        .resource_dir()
        .map_err(|_| "无法确定应用资源目录。")?
        .join("runtime"))
}
fn settings_view(app: &tauri::AppHandle, control: &mut Control) -> Result<Value, String> {
    let store = open_store(app, control)?;
    let (settings, revision, gemini, openai) = store.settings_snapshot()?;
    let present = |provider: &str| match provider {
        "gemini" => gemini,
        "openai" => openai,
        _ => false,
    };
    let key_present = present(&settings.provider);
    let image_key_present = present(settings.effective_image_provider());
    Ok(
        json!({"settings":settings,"revision":revision,"keyPresent":key_present,"imageKeyPresent":image_key_present,"providerKeys":{"gemini":gemini,"openai":openai},"runtimeConfigured":provider_configuration(&store).map(|(settings,key,image_key)| provider_ready(&settings,&key,&image_key)).unwrap_or(false),"credentialError":null,"platform":std::env::consts::OS}),
    )
}
fn open_store(app: &tauri::AppHandle, control: &mut Control) -> Result<config::Store, String> {
    let (file, data) = config::directories(app)?;
    if (control.runtime.is_some() || control.starting) && !file.is_file() {
        return Err("共享设置数据库不可用，请保留现有配置后重试。".into());
    }
    config::Store::open(&file, &data)
}
// Read-only needs nothing; each active API provider needs its own credential.
fn provider_ready(settings: &Settings, key: &str, image_key: &str) -> bool {
    let api = |name: &str| ["gemini", "openai"].contains(&name);
    let image = settings.effective_image_provider();
    settings.provider == "readonly"
        || (!(api(&settings.provider) && key.is_empty())
            && !(image != settings.provider && api(image) && image_key.is_empty()))
}
// Invocation overrides never mutate the saved settings or import environment credentials.
fn provider_configuration(store: &config::Store) -> Result<(Settings, String, String), String> {
    provider_configuration_with(store, |name| std::env::var(name).ok())
}
fn provider_configuration_with(
    store: &config::Store,
    read: impl Fn(&str) -> Option<String>,
) -> Result<(Settings, String, String), String> {
    let mut settings = store.settings()?;
    if let Some(value) = read("SHIQU_AI_PROVIDER") {
        settings.provider = value;
    }
    // Blank keeps the saved image choice; read-only ignores the image side, matching the CLI.
    if let Some(value) = read("SHIQU_IMAGE_PROVIDER").filter(|value| !value.trim().is_empty()) {
        if settings.provider != "readonly" {
            settings.image_provider = value.trim().into();
        }
    }
    for (name, target) in [
        ("GEMINI_TEXT_MODEL", &mut settings.text_model),
        ("GEMINI_IMAGE_MODEL", &mut settings.image_model),
        ("OPENAI_TEXT_MODEL", &mut settings.openai_text_model),
        ("OPENAI_IMAGE_MODEL", &mut settings.openai_image_model),
        ("CODEX_MODEL", &mut settings.codex_model),
        ("CODEX_BIN", &mut settings.codex_path),
        ("SHIQU_CODEX_HOME", &mut settings.codex_home),
        (
            "CODEX_REASONING_EFFORT",
            &mut settings.codex_reasoning_effort,
        ),
    ] {
        if let Some(value) = read(name) {
            *target = value;
        }
    }
    let mut efforts =
        serde_json::to_value(&settings.task_reasoning_efforts).map_err(|_| "任务推理设置无效。")?;
    for task in [
        "suggest", "art", "frames", "outline", "plan", "review", "repair",
    ] {
        if let Some(value) = read(&format!("SHIQU_REASONING_{}", task.to_uppercase())) {
            efforts[task] = value.into();
        }
    }
    settings.task_reasoning_efforts =
        serde_json::from_value(efforts).map_err(|_| "任务推理设置无效。")?;
    settings.validate()?;
    let credential = |provider: &str| -> Result<String, String> {
        let name = match provider {
            "openai" => Some("OPENAI_API_KEY"),
            "gemini" => Some("GEMINI_API_KEY"),
            _ => None,
        };
        match name.and_then(&read) {
            Some(value) => config::validate_key(&value),
            None => store.key_for(provider),
        }
    };
    let key = credential(&settings.provider)?;
    let image = settings.effective_image_provider();
    let image_key = if image == settings.provider {
        String::new()
    } else {
        credential(image)?
    };
    Ok((settings, key, image_key))
}

#[tauri::command]
async fn get_settings(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
) -> Result<Value, String> {
    let shared = state.0.clone();
    blocking(move || {
        let mut control = shared.lock().map_err(|_| "服务控制器不可用。")?;
        settings_view(&app, &mut control)
    })
    .await
}

#[tauri::command]
async fn save_settings(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
    settings: config::NativeSettings,
    expected_revision: i64,
) -> Result<Value, String> {
    let shared = state.0.clone();
    blocking(move || {
        let mut control = shared.lock().map_err(|_| "服务控制器不可用。")?;
        if control.starting || control.runtime.is_some() || control.maintaining_library {
            return Err("请先停止服务，再修改本机设置。".into());
        }
        let mut store = open_store(&app, &mut control)?;
        let merged = settings.merge(store.settings()?);
        store.save_at(&merged, config::KeyChange::Keep, Some(expected_revision))?;
        drop(store);
        settings_view(&app, &mut control)
    })
    .await
}

#[tauri::command]
async fn detect_node(
    app: tauri::AppHandle,
    node_path: String,
) -> Result<runtime::NodeInfo, String> {
    blocking(move || runtime::node_info(&node_path, &resource_root(&app)?)).await
}

#[tauri::command]
async fn choose_path(app: tauri::AppHandle, kind: String) -> Result<Option<String>, String> {
    blocking(move || {
        let dialog = app.dialog().file();
        let chosen = match kind.as_str() {
            "codex" | "cloudflared" => dialog.blocking_pick_file(),
            "classicsZip" => dialog.add_filter("ZIP", &["zip"]).blocking_pick_file(),
            "data" | "codexHome" => dialog.blocking_pick_folder(),
            _ => return Err("文件选择类型无效。".into()),
        };
        chosen
            .map(|file| {
                file.into_path()
                    .map(|path| path.to_string_lossy().into())
                    .map_err(|_| "请选择本机路径。".into())
            })
            .transpose()
    })
    .await
}

#[tauri::command]
async fn classics_operation(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
    mut request: Value,
) -> Result<Value, String> {
    let shared = state.0.clone();
    blocking(move || {
        let root = resource_root(&app)?;
        let (settings_file, _) = config::directories(&app)?;
        let operation = request["operation"].as_str().unwrap_or_default();
        let writes = matches!(operation, "install" | "attach");
        let fields = request.as_object_mut().ok_or("古典书库请求无效。")?;
        fields.insert("settingsFile".into(), json!(settings_file));
        if writes {
            let mut control = shared.lock().map_err(|_| "服务控制器不可用。")?;
            if control.maintaining_library || control.starting {
                return Err("已有本机操作正在进行，请稍后重试。".into());
            }
            let store = open_store(&app, &mut control)?;
            fields.insert(
                "worksDirectory".into(),
                json!(store.settings()?.data_directory),
            );
            control.maintaining_library = true;
        }
        let result = runtime::classics_operation(&root, request, |value| {
            let _ = app.emit_to("main", "classics-progress", value);
        });
        if writes {
            shared
                .lock()
                .map_err(|_| "服务控制器不可用。")?
                .maintaining_library = false;
        }
        result
    })
    .await
}

#[tauri::command]
async fn library_backup(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
    mut request: Value,
) -> Result<Value, String> {
    let shared = state.0.clone();
    blocking(move || {
        let operation = request["operation"].as_str().unwrap_or_default().to_owned();
        let root = resource_root(&app)?;
        let mut control = shared.lock().map_err(|_| "服务控制器不可用。")?;
        if let Some(error) = maintenance_refusal(&control, &operation) {
            return Err(error.into());
        }
        let store = open_store(&app, &mut control)?;
        let settings = store.settings()?;
        if request["library"].as_str() != Some(settings.data_directory.as_str()) {
            return Err("已保存的书库位置已更改，请刷新设置后重试。".into());
        }
        let fields = request.as_object_mut().ok_or("备份维护请求无效。")?;
        fields.insert("library".into(), json!(settings.data_directory));
        drop(store);
        control.maintaining_library = true;
        drop(control);
        let result = runtime::backup_operation(&root, request);
        shared
            .lock()
            .map_err(|_| "服务控制器不可用。")?
            .maintaining_library = false;
        let result = result?;
        if operation == "reveal" {
            let path = result["path"].as_str().ok_or("备份路径无效。")?;
            app.opener()
                .reveal_item_in_dir(path)
                .map_err(|_| "无法在文件管理器中定位备份。")?;
        }
        Ok(result)
    })
    .await
}

#[tauri::command]
async fn start_server(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
) -> Result<Value, String> {
    let shared = state.0.clone();
    blocking(move || {
        let mut control = shared.lock().map_err(|_| "服务控制器不可用。")?;
        if let Some(error) = start_refusal(&control) {
            return Err(error.into());
        }
        if let Some(runtime) = &mut control.runtime {
            return Ok(runtime.snapshot());
        }
        if control.maintaining_library {
            return Err("书库维护正在进行，请稍候。".into());
        }
        if control.starting {
            return Err("服务正在启动或升级书库，请等待完成。".into());
        }
        let store = open_store(&app, &mut control)?;
        let settings = store.settings()?;
        let (settings_file, _) = config::directories(&app)?;
        let root = resource_root(&app)?;
        control.starting = true;
        *control.progress.lock().map_err(|_| "服务状态不可用。")? =
            json!({"running":false,"phoneUrls":[],"state":"starting"});
        let progress = control.progress.clone();
        drop(store);
        drop(control);
        let result = runtime::start(&settings, &settings_file, &root, move |value| {
            if let Ok(mut current) = progress.lock() {
                *current = value;
            }
        });
        let mut control = shared.lock().map_err(|_| "服务控制器不可用。")?;
        control.starting = false;
        match result {
            Ok(runtime) => {
                let result = runtime.status.clone();
                control.runtime = Some(runtime);
                control.last_error = None;
                Ok(result)
            }
            Err(error) => {
                control.last_error = Some(error.clone());
                Err(error)
            }
        }
    })
    .await
}

fn stop_control(state: &DesktopState) -> Result<(), String> {
    // 系统退出必须释放子进程；升级期间释放互斥锁等待，不中断升级。
    loop {
        let mut control = state.0.lock().map_err(|_| "服务控制器不可用。")?;
        if control.starting || control.maintaining_library {
            drop(control);
            std::thread::sleep(std::time::Duration::from_millis(100));
            continue;
        }
        let draining = control.draining;
        let result = control
            .runtime
            .take()
            .map_or(Ok(()), |mut runtime| runtime.stop(draining));
        control.draining = false;
        control.last_error = result.as_ref().err().cloned();
        if result.is_err() {
            control.quit_pending = false;
        }
        return result;
    }
}
/// 子进程已退出：等候停止或接入端确认原服务停止后，退出码 0 表示正常停止。
fn settle_exit(control: &mut Control, success: bool) {
    let attached = control.runtime.as_ref().is_some_and(|r| r.attached);
    drop(control.runtime.take());
    control.last_error = service_exit_error(success, control.draining, attached);
    control.draining = false;
}
fn service_exit_error(success: bool, draining: bool, attached: bool) -> Option<String> {
    (!(success && (draining || attached))).then(|| "服务已退出，请检查设置后重新启动。".into())
}
/// 等候停止或正在退出时不接受启动，避免把仍在收尾的实例当作已启动，也避免重启与退出竞争。
fn start_refusal(control: &Control) -> Option<&'static str> {
    if control.quit_pending {
        return Some("拾趣正在退出。");
    }
    control
        .draining
        .then_some("服务正在停止，请等待完成后再启动。")
}
/// 书库维护入口的拒绝原因；退出等候期间不开始新的维护，只允许查看列表、读取备份信息和打开位置。
fn maintenance_refusal(control: &Control, operation: &str) -> Option<&'static str> {
    if control.quit_pending && !matches!(operation, "list" | "inspect" | "reveal") {
        return Some("拾趣正在退出，请稍候。");
    }
    if control.maintaining_library {
        return Some("书库维护正在进行，请稍候。");
    }
    (operation == "create" && control.starting).then_some("书库升级或启动尚未完成，请等待。")
}
/// 停止后的状态；退出等候中保留退出标记，控制台据此放弃重启。
fn stopped_status(control: &Control) -> Value {
    json!({"running":false,"state":if control.last_error.is_some(){"failed"}else{"stopped"},"phoneUrls":[],"error":control.last_error,"quitting":control.quit_pending})
}
/// 等候结束后在同一把锁下提交停服，避免备份查询插入两个步骤之间。
fn request_stop_control(state: &DesktopState, wait_until_ready: bool) -> Result<bool, String> {
    let mut control = loop {
        let control = state.0.lock().map_err(|_| "服务控制器不可用。")?;
        if !control.starting && !control.maintaining_library {
            break control;
        }
        if !wait_until_ready {
            return Err("书库启动或维护尚未完成，请等待。".into());
        }
        drop(control);
        std::thread::sleep(std::time::Duration::from_millis(100));
    };
    if control.draining {
        return Ok(false);
    }
    if let Some(runtime) = &mut control.runtime {
        if !runtime.request_stop()? {
            control.draining = true;
            return Ok(false);
        }
        drop(control.runtime.take());
        control.last_error = None;
    }
    Ok(true)
}
/// 退出应用：空闲时立即退出；有进行中的工作时显示控制台，等已领取的步骤保存、子进程自行退出后再退出。
/// 启动或书库维护期间先等其结束，再进入同一等候流程；只有「立即退出」强停。
fn quit(app: &tauri::AppHandle, force: bool) -> Result<(), String> {
    let state = app.state::<DesktopState>().inner().clone();
    if force {
        stop_control(&state)?;
        app.exit(0);
        return Ok(());
    }
    {
        let mut control = state.0.lock().map_err(|_| "服务控制器不可用。")?;
        if control.quit_pending {
            drop(control);
            show(app);
            return Ok(());
        }
        control.quit_pending = true;
    }
    show(app);
    match request_stop_control(&state, true) {
        Ok(true) => {
            app.exit(0);
            return Ok(());
        }
        Ok(false) => {}
        Err(error) => {
            if let Ok(mut control) = state.0.lock() {
                control.quit_pending = false;
            }
            return Err(error);
        }
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_millis(200));
        let Ok(mut control) = state.0.lock() else {
            return;
        };
        if !control.quit_pending {
            return;
        }
        if let Some(runtime) = &mut control.runtime {
            match runtime.child.try_wait() {
                Ok(None) => continue,
                Ok(Some(exit)) => settle_exit(&mut control, exit.success()),
                Err(_) => settle_exit(&mut control, false),
            }
        }
        if control.last_error.is_some() {
            control.quit_pending = false;
            drop(control);
            show(&app);
            return;
        }
        drop(control);
        app.exit(0);
        return;
    });
    Ok(())
}
#[tauri::command]
async fn stop_server(state: tauri::State<'_, DesktopState>) -> Result<Value, String> {
    let state = state.inner().clone();
    blocking(move || {
        request_stop_control(&state, false)?;
        let mut control = state.0.lock().map_err(|_| "服务控制器不可用。")?;
        control_status(&mut control)
    })
    .await
}
#[tauri::command]
async fn force_stop(state: tauri::State<'_, DesktopState>) -> Result<Value, String> {
    let state = state.inner().clone();
    blocking(move || {
        stop_control(&state)?;
        Ok(json!({"running":false,"phoneUrls":[]}))
    })
    .await
}
#[tauri::command]
async fn server_status(state: tauri::State<'_, DesktopState>) -> Result<Value, String> {
    let shared = state.0.clone();
    blocking(move || {
        let mut control = shared.lock().map_err(|_| "服务控制器不可用。")?;
        control_status(&mut control)
    })
    .await
}
// 停止应答与轮询共用同一状态。轮询先收尾时仍保留停止失败和退出标记。
fn control_status(control: &mut Control) -> Result<Value, String> {
    if control.starting {
        return Ok(control
            .progress
            .lock()
            .map_err(|_| "服务状态不可用。")?
            .clone());
    }
    if let Some(runtime) = &mut control.runtime {
        match runtime.child.try_wait() {
            Ok(None) => {
                let mut status = runtime.snapshot();
                if control.draining {
                    status["state"] = json!("stopping");
                    status["quitting"] = json!(control.quit_pending);
                }
                return Ok(status);
            }
            Ok(Some(exit)) => settle_exit(control, exit.success()),
            Err(_) => settle_exit(control, false),
        }
    }
    Ok(stopped_status(control))
}

// 只允许服务根页及一个固定生成设置深链，不接收任意路径、查询或片段。
fn reader_url(url: &str, generation_settings: bool, attached: bool) -> Result<tauri::Url, String> {
    let mut parsed = tauri::Url::parse(url).map_err(|_| "服务地址无效。")?;
    let ip = parsed.host_str().and_then(|host| {
        host.trim_matches(&['[', ']'][..])
            .parse::<std::net::IpAddr>()
            .ok()
    });
    if parsed.scheme() != "http"
        || !(parsed.host_str() == Some("127.0.0.1") || attached && ip.is_some())
        || parsed.as_str() != format!("{}/", parsed.origin().ascii_serialization())
        || (url != parsed.origin().ascii_serialization()
            && url != format!("{}/", parsed.origin().ascii_serialization()))
    {
        return Err("服务地址无效。".into());
    }
    if generation_settings {
        parsed.set_fragment(Some("provider-settings"));
    }
    Ok(parsed)
}
#[tauri::command]
fn open_reader(
    app: tauri::AppHandle,
    state: tauri::State<'_, DesktopState>,
    generation_settings: Option<bool>,
) -> Result<(), String> {
    let mut control = state.0.lock().map_err(|_| "服务控制器不可用。")?;
    let status = control.runtime.as_mut().ok_or("请先启动服务。")?.snapshot();
    if status["running"] != true {
        return Err("请先启动服务。".into());
    }
    let parsed = reader_url(
        status["url"].as_str().ok_or("服务地址无效。")?,
        generation_settings.unwrap_or(false),
        status["attached"] == true,
    )?;
    app.opener()
        .open_url(parsed.as_str(), None::<&str>)
        .map_err(|_| "无法打开默认浏览器，请复制本机链接。".into())
}
#[tauri::command]
fn open_release_download(app: tauri::AppHandle) -> Result<(), String> {
    // 仅打开官方发布页，外部发行版元数据不决定跳转地址。
    app.opener()
        .open_url(
            "https://github.com/yysun/shiqu/releases/latest",
            None::<&str>,
        )
        .map_err(|_| "无法打开默认浏览器。".into())
}
#[tauri::command]
async fn quit_app(app: tauri::AppHandle, force: Option<bool>) -> Result<(), String> {
    blocking(move || quit(&app, force.unwrap_or(false))).await
}
fn show(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show(app)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(DesktopState::default())
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            detect_node,
            choose_path,
            library_backup,
            classics_operation,
            start_server,
            stop_server,
            server_status,
            open_reader,
            open_release_download,
            force_stop,
            quit_app
        ])
        .setup(|app| {
            // macOS 菜单的系统退出项直接终止进程；换成同名项，⌘Q 与托盘退出一样先等当前步骤保存。
            #[cfg(target_os = "macos")]
            {
                use tauri::menu::MenuItemKind;
                let handle = app.handle();
                let menu = Menu::default(handle)?;
                if let Some(MenuItemKind::Submenu(application)) = menu.items()?.into_iter().next() {
                    let last = application.items()?.len();
                    if last > 0 {
                        application.remove_at(last - 1)?;
                    }
                    application.append(&MenuItem::with_id(
                        handle,
                        "app-quit",
                        "退出拾趣",
                        true,
                        Some("CmdOrCtrl+Q"),
                    )?)?;
                }
                app.set_menu(menu)?;
                app.on_menu_event(|app, event| {
                    if event.id().as_ref() == "app-quit" {
                        thread_stop(app.clone(), true);
                    }
                });
            }
            let show_item = MenuItem::with_id(app, "show", "打开拾趣控制台", true, None::<&str>)?;
            let stop_item = MenuItem::with_id(app, "stop", "停止服务", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出拾趣", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &stop_item, &quit_item])?;
            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("拾趣")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show(app),
                    "stop" | "quit" => {
                        let app = app.clone();
                        let quit = event.id.as_ref() == "quit";
                        thread_stop(app, quit);
                    }
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("Desktop startup failed");
    app.run(|app, event| match event {
        tauri::RunEvent::Exit => {
            let _ = stop_control(app.state::<DesktopState>().inner());
        }
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => show(app),
        _ => {}
    });
}
fn thread_stop(app: tauri::AppHandle, quitting: bool) {
    std::thread::spawn(move || {
        let result = if quitting {
            quit(&app, false)
        } else {
            request_stop_control(app.state::<DesktopState>().inner(), false).map(|stopped| {
                if !stopped {
                    show(&app);
                }
            })
        };
        if let Err(error) = result {
            app.dialog().message(error).show(|_| {});
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn drained_exit_counts_as_stopped_and_blocks_restart_until_then() {
        let mut control = Control::default();
        control.draining = true;
        assert!(start_refusal(&control).is_some());
        settle_exit(&mut control, true);
        assert_eq!(control.last_error, None);
        assert!(!control.draining);
        assert!(start_refusal(&control).is_none());
        // 非等候中的退出、等候中以非零码退出均记为失败。
        settle_exit(&mut control, true);
        assert!(control.last_error.is_some());
        control.draining = true;
        settle_exit(&mut control, false);
        assert!(control.last_error.is_some());
        // 接入服务由原终端停止时，桥接验证回执后以 0 退出，无需本地等候标记。
        assert!(service_exit_error(true, false, true).is_none());
        assert!(service_exit_error(false, false, true).is_some());
        // 退出中不接受重启，也不开始新的书库维护；最终状态保留退出标记。
        control.quit_pending = true;
        assert!(start_refusal(&control).is_some());
        assert!(maintenance_refusal(&control, "create").is_some());
        assert!(maintenance_refusal(&control, "restore").is_some());
        assert!(maintenance_refusal(&control, "list").is_none());
        assert_eq!(stopped_status(&control)["quitting"], true);
        control.quit_pending = false;
        assert!(maintenance_refusal(&control, "create").is_none());
        assert_eq!(stopped_status(&control)["quitting"], false);
    }
    #[test]
    fn quit_waits_for_startup_or_maintenance_without_holding_the_lock() {
        let state = DesktopState::default();
        state.0.lock().unwrap().maintaining_library = true;
        let waiting = state.clone();
        let (send, receive) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            assert!(request_stop_control(&waiting, true).unwrap());
            send.send(()).unwrap();
        });
        assert!(receive
            .recv_timeout(std::time::Duration::from_millis(250))
            .is_err());
        // 等待期间状态查询仍可取得锁。
        drop(state.0.lock().unwrap());
        state.0.lock().unwrap().maintaining_library = false;
        receive
            .recv_timeout(std::time::Duration::from_secs(2))
            .unwrap();
    }
    #[test]
    fn stop_preserves_failure_already_settled_by_status_poll() {
        let state = DesktopState::default();
        {
            let mut control = state.0.lock().unwrap();
            control.draining = true;
            control.quit_pending = true;
            settle_exit(&mut control, false);
        }
        assert!(request_stop_control(&state, false).unwrap());
        let status = control_status(&mut state.0.lock().unwrap()).unwrap();
        assert_eq!(status["state"], "failed");
        assert!(status["error"].is_string());
        assert_eq!(status["quitting"], true);
    }
    #[test]
    fn stop_and_exit_wait_for_startup_without_holding_the_controller_lock() {
        let state = DesktopState::default();
        state.0.lock().unwrap().starting = true;
        let stopping = state.clone();
        let (send, receive) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            stop_control(&stopping).unwrap();
            send.send(()).unwrap();
        });
        assert!(receive
            .recv_timeout(std::time::Duration::from_millis(20))
            .is_err());
        state.0.lock().unwrap().starting = false;
        receive
            .recv_timeout(std::time::Duration::from_secs(2))
            .unwrap();
    }
    #[test]
    fn browser_opener_accepts_only_root_and_fixed_settings_fragment() {
        assert_eq!(
            reader_url("http://[::1]:3000", false, true)
                .unwrap()
                .as_str(),
            "http://[::1]:3000/"
        );
        assert!(reader_url("http://example.org:3000", false, true).is_err());
        assert_eq!(
            reader_url("http://127.0.0.1:3000", false, false)
                .unwrap()
                .as_str(),
            "http://127.0.0.1:3000/"
        );
        assert_eq!(
            reader_url("http://127.0.0.1:3000/", true, false)
                .unwrap()
                .as_str(),
            "http://127.0.0.1:3000/#provider-settings"
        );
        for url in [
            "https://127.0.0.1:3000/",
            "http://localhost:3000/",
            "http://user:secret@127.0.0.1:3000/",
            "http://127.0.0.1:3000/read",
            "http://127.0.0.1:3000/?",
            "http://127.0.0.1:3000/#",
            "http://127.0.0.1:3000/#other",
            "http://127.0.0.1:3000/read/..",
            "http://127.0.0.1:3000/%2e",
            "http://127.1:3000/",
        ] {
            assert!(reader_url(url, true, false).is_err(), "{}", url);
        }
    }
    #[test]
    fn provider_commands_only_use_committed_database_configuration() {
        let folder =
            std::env::temp_dir().join(format!("shiqu-command-config-{}", std::process::id()));
        let file = folder.join("desktop.sqlite");
        let mut store = config::Store::open(&file, &folder).unwrap();
        let mut settings = store.settings().unwrap();
        settings.text_model = "saved-model".into();
        store
            .save(&settings, config::KeyChange::Set("disposable-command-key"))
            .unwrap();
        drop(store);
        let mut store = config::Store::open(&file, &folder).unwrap();
        let (loaded, key, _) = provider_configuration_with(&store, |_| None).unwrap();
        assert_eq!(loaded.text_model, "saved-model");
        assert_eq!(key, "disposable-command-key");
        store.save(&settings, config::KeyChange::Delete).unwrap();
        assert!(provider_configuration_with(&store, |_| None)
            .unwrap()
            .1
            .is_empty());
        #[cfg(not(windows))]
        {
            settings.provider = "codex".into();
            store.save(&settings, config::KeyChange::Keep).unwrap();
            assert!(provider_configuration_with(&store, |_| None)
                .unwrap()
                .1
                .is_empty());
        }
        drop(store);
        std::fs::remove_dir_all(folder).unwrap();
    }
    #[test]
    fn provider_environment_is_invocation_only_and_does_not_import_credentials() {
        let folder =
            std::env::temp_dir().join(format!("shiqu-provider-env-{}", std::process::id()));
        let file = folder.join("desktop.sqlite");
        let mut store = config::Store::open(&file, &folder).unwrap();
        let settings = store.settings().unwrap();
        store
            .save(&settings, config::KeyChange::Set("saved-gemini"))
            .unwrap();
        let revision = store.revision().unwrap();
        let (effective, key, _) = provider_configuration_with(&store, |name| match name {
            "SHIQU_AI_PROVIDER" => Some("openai".into()),
            "OPENAI_API_KEY" => Some("env-only-key".into()),
            "OPENAI_TEXT_MODEL" => Some("env-model".into()),
            _ => None,
        })
        .unwrap();
        assert_eq!(effective.provider, "openai");
        assert_eq!(effective.openai_text_model, "env-model");
        assert_eq!(key, "env-only-key");
        assert_eq!(store.settings().unwrap().provider, "gemini");
        assert!(store.key_for("openai").unwrap().is_empty());
        assert_eq!(store.revision().unwrap(), revision);
        assert!(
            provider_configuration_with(&store, |name| if name == "GEMINI_API_KEY" {
                Some("private-invalid\nkey".into())
            } else {
                None
            })
            .is_err()
        );
        drop(store);
        std::fs::remove_dir_all(folder).unwrap();
    }
    #[test]
    fn separate_image_provider_uses_its_own_credential_and_readiness() {
        let folder =
            std::env::temp_dir().join(format!("shiqu-image-provider-{}", std::process::id()));
        let file = folder.join("desktop.sqlite");
        let mut store = config::Store::open(&file, &folder).unwrap();
        let mut settings = store.settings().unwrap();
        settings.provider = "openai".into();
        settings.image_provider = "gemini".into();
        store
            .save_keys_at(
                &settings,
                &[
                    ("openai", config::KeyChange::Set("text-only-key")),
                    ("gemini", config::KeyChange::Keep),
                ],
                None,
            )
            .unwrap();
        let (loaded, key, image_key) = provider_configuration_with(&store, |_| None).unwrap();
        assert_eq!(loaded.image_provider, "gemini");
        assert_eq!((key.as_str(), image_key.as_str()), ("text-only-key", ""));
        assert!(!provider_ready(&loaded, &key, &image_key));
        store
            .save_keys_at(
                &settings,
                &[("gemini", config::KeyChange::Set("image-only-key"))],
                None,
            )
            .unwrap();
        let (loaded, key, image_key) = provider_configuration_with(&store, |_| None).unwrap();
        assert_eq!(image_key, "image-only-key");
        assert!(provider_ready(&loaded, &key, &image_key));
        // The image override is invocation-only; an unused provider's key is never read.
        let (effective, _, image_key) = provider_configuration_with(&store, |name| match name {
            "SHIQU_IMAGE_PROVIDER" => Some("openai".into()),
            _ => None,
        })
        .unwrap();
        assert_eq!(effective.effective_image_provider(), "openai");
        assert!(image_key.is_empty());
        assert_eq!(store.settings().unwrap().image_provider, "gemini");
        // Blank keeps the saved choice; read-only ignores an invalid image override.
        let blank = provider_configuration_with(&store, |name| {
            (name == "SHIQU_IMAGE_PROVIDER").then(|| " ".into())
        })
        .unwrap();
        assert_eq!(blank.0.image_provider, "gemini");
        assert!(provider_configuration_with(&store, |name| match name {
            "SHIQU_AI_PROVIDER" => Some("readonly".into()),
            "SHIQU_IMAGE_PROVIDER" => Some("invalid".into()),
            _ => None,
        })
        .is_ok());
        settings.provider = "readonly".into();
        assert!(store
            .save_keys_at(&settings, &[("gemini", config::KeyChange::Delete)], None)
            .is_err());
        assert_eq!(store.key_for("gemini").unwrap(), "image-only-key");
        settings.provider = "openai".into();
        settings.image_provider.clear();
        assert!(store
            .save_keys_at(&settings, &[("gemini", config::KeyChange::Delete)], None)
            .is_err());
        store.save(&settings, config::KeyChange::Keep).unwrap();
        let saved: serde_json::Value = serde_json::to_value(store.settings().unwrap()).unwrap();
        assert!(saved.get("imageProvider").is_none());
        drop(store);
        std::fs::remove_dir_all(folder).unwrap();
    }
}
