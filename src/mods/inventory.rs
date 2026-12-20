use std::path::{Path, PathBuf};

pub(crate) fn resolve(command: &str, dirs: &[PathBuf]) -> Option<PathBuf> {
    let name = Path::new(command);
    if name.is_absolute() {
        return candidate(name.to_owned());
    }
    if name.file_name() != Some(name.as_os_str()) {
        return None;
    }
    dirs.iter()
        .filter(|dir| dir.is_absolute())
        .find_map(|dir| candidate(dir.join(name)))
}

fn candidate(path: PathBuf) -> Option<PathBuf> {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let meta = path.metadata().ok()?;
        (meta.is_file() && meta.permissions().mode() & 0o111 != 0).then_some(path)
    }
    #[cfg(windows)]
    {
        let extensions = ["exe", "cmd", "bat", "com"];
        if let Some(ext) = path.extension() {
            return (extensions.iter().any(|e| ext.eq_ignore_ascii_case(e)) && path.is_file())
                .then_some(path);
        }
        extensions
            .iter()
            .map(|ext| path.with_extension(ext))
            .find(|p| p.is_file())
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    #[test]
    fn detects_only_executable_files_without_running_them() {
        let root = std::env::temp_dir().join(format!("herdr-inventory-{}", std::process::id()));
        std::fs::create_dir(&root).unwrap();
        let cli = root.join("agent");
        let marker = root.join("executed");
        std::fs::write(&cli, format!("#!/bin/sh\ntouch '{}'\n", marker.display())).unwrap();
        let dirs = [root.clone()];
        assert_eq!(resolve("missing", &dirs), None);
        assert_eq!(resolve("agent", &dirs), None);
        std::fs::set_permissions(&cli, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(resolve("agent", &dirs), Some(cli.clone()));
        assert_eq!(resolve("agent --version", &dirs), None);
        assert_eq!(resolve(root.to_str().unwrap(), &dirs), None);
        assert!(!marker.exists());
        std::fs::remove_dir_all(root).unwrap();
    }
}
