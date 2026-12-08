import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";

function isWsl(): boolean {
  try {
    return /microsoft/i.test(readFileSync("/proc/version", "utf8"));
  } catch {
    return false;
  }
}

/** The command that opens `url` in the user's default browser on this platform. */
export function browserCommand(
  url: string,
  platform = process.platform,
  wsl = isWsl(),
): [string, string[]] {
  if (platform === "darwin") return ["open", [url]];
  if (platform === "win32") return ["cmd", ["/c", "start", '""', url]];
  if (wsl)
    return [
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", `Start-Process '${url}'`],
    ];
  return ["xdg-open", [url]];
}

/** Opens the page in the default browser. Failure is reported, not thrown: the URL is also shown to the user. */
export function openBrowser(url: string): Promise<boolean> {
  if (!/^http:\/\/localhost:\d+\/\?t=[0-9a-f]+$/.test(url))
    throw new Error("refusing to open an unexpected URL");
  const [command, args] = browserCommand(url);
  return new Promise((done) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore" });
    child.once("error", (error) => {
      process.stderr.write(
        `kobayashi: could not open a browser with ${command}: ${error.message}\n`,
      );
      done(false);
    });
    child.once("spawn", () => {
      child.unref();
      done(true);
    });
  });
}
