export type LaunchdJob = {
  readonly label: string;
  readonly programArguments: readonly string[];
  readonly orchHome: string;
  /** The PATH orchd runs with: launchd gives it almost none. */
  readonly path: string;
  readonly logPath: string;
};

function escape(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** A launchd agent that starts orchd at login and restarts it whenever it exits. */
export function launchdPlist(job: LaunchdJob): string {
  const args = job.programArguments.map((arg) => `    <string>${escape(arg)}</string>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    "<dict>",
    "  <key>Label</key>",
    `  <string>${escape(job.label)}</string>`,
    "  <key>ProgramArguments</key>",
    "  <array>",
    ...args,
    "  </array>",
    "  <key>EnvironmentVariables</key>",
    "  <dict>",
    "    <key>ORCH_HOME</key>",
    `    <string>${escape(job.orchHome)}</string>`,
    "    <key>PATH</key>",
    `    <string>${escape(job.path)}</string>`,
    "  </dict>",
    "  <key>RunAtLoad</key>",
    "  <true/>",
    "  <key>KeepAlive</key>",
    "  <true/>",
    "  <key>StandardOutPath</key>",
    `  <string>${escape(job.logPath)}</string>`,
    "  <key>StandardErrorPath</key>",
    `  <string>${escape(job.logPath)}</string>`,
    "</dict>",
    "</plist>",
    "",
  ].join("\n");
}
