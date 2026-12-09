import type { RecordedHook } from "@/testing/fixtures/signals.fixture.ts";

/** Every hook a real Claude session fired in the M0 spike (permission prompts, a denied
 * and a rejected write, two MCP calls moved to the background, task notifications, a
 * compaction, subagent stops), trimmed to the fields orch reads. */
export const SPIKE_SESSION: readonly RecordedHook[] = [
  {
    atMs: 0,
    event: "SessionStart",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "SessionStart",
      source: "startup",
    },
  },
  {
    atMs: 16096,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "Use the Bash tool to run exactly: echo one > /tmp/orch-spike/spikes/proj/out1.txt  -- then reply done.",
    },
  },
  {
    atMs: 18181,
    event: "PreToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: {
        command: "echo one > /tmp/orch-spike/spikes/proj/out1.txt",
        description: 'Write "one" to out1.txt at the given path',
      },
      tool_use_id: "toolu_01NBkNVJ66qCr8tP62MFvY3o",
    },
  },
  {
    atMs: 18285,
    event: "PermissionRequest",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PermissionRequest",
      tool_name: "Bash",
      tool_input: {
        command: "echo one > /tmp/orch-spike/spikes/proj/out1.txt",
        description: 'Write "one" to out1.txt at the given path',
      },
    },
  },
  {
    atMs: 24310,
    event: "Notification",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Notification",
      notification_type: "permission_prompt",
      message: "Claude needs your permission",
    },
  },
  {
    atMs: 39299,
    event: "PostToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: {
        command: "echo one > /tmp/orch-spike/spikes/proj/out1.txt",
        description: 'Write "one" to out1.txt at the given path',
      },
      tool_use_id: "toolu_01NBkNVJ66qCr8tP62MFvY3o",
    },
  },
  {
    atMs: 40401,
    event: "Stop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
    },
  },
  {
    atMs: 41897,
    event: "SubagentStop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "SubagentStop",
      stop_hook_active: false,
      background_tasks: [],
      agent_id: "a9f7dd13b57a6e93a",
      agent_type: "",
    },
  },
  {
    atMs: 85807,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "Use the Bash tool to run exactly: echo two > /tmp/orch-spike/spikes/proj/out2.txt  -- if it is denied, reply with the denial reason and stop.",
    },
  },
  {
    atMs: 87286,
    event: "PreToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: {
        command: "echo two > /tmp/orch-spike/spikes/proj/out2.txt",
        description: 'Write "two" to out2.txt at the given path',
      },
      tool_use_id: "toolu_01FyF7ZHEjWRUdi7kLvdFq25",
    },
  },
  {
    atMs: 87372,
    event: "PermissionRequest",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PermissionRequest",
      tool_name: "Bash",
      tool_input: {
        command: "echo two > /tmp/orch-spike/spikes/proj/out2.txt",
        description: 'Write "two" to out2.txt at the given path',
      },
    },
  },
  {
    atMs: 93744,
    event: "Stop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
    },
  },
  {
    atMs: 122118,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "Use the Bash tool to run exactly: echo three > /tmp/orch-spike/spikes/proj/out3.txt  -- then reply done.",
    },
  },
  {
    atMs: 123532,
    event: "PreToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: {
        command: "echo three > /tmp/orch-spike/spikes/proj/out3.txt",
        description: 'Write "three" to out3.txt at the given path',
      },
      tool_use_id: "toolu_01MDADPedZXmzhVuv7axjGr9",
    },
  },
  {
    atMs: 123621,
    event: "PermissionRequest",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PermissionRequest",
      tool_name: "Bash",
      tool_input: {
        command: "echo three > /tmp/orch-spike/spikes/proj/out3.txt",
        description: 'Write "three" to out3.txt at the given path',
      },
    },
  },
  {
    atMs: 129654,
    event: "Notification",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Notification",
      notification_type: "permission_prompt",
      message: "Claude needs your permission",
    },
  },
  {
    atMs: 196950,
    event: "PostToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: {
        command: "echo three > /tmp/orch-spike/spikes/proj/out3.txt",
        description: 'Write "three" to out3.txt at the given path',
      },
      tool_use_id: "toolu_01MDADPedZXmzhVuv7axjGr9",
    },
  },
  {
    atMs: 198175,
    event: "Stop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
    },
  },
  {
    atMs: 211874,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "Use the Bash tool to run exactly: echo four > /tmp/orch-spike/spikes/proj/out4.txt  -- if it is rejected, reply rejected and stop.",
    },
  },
  {
    atMs: 213491,
    event: "PreToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: {
        command: "echo four > /tmp/orch-spike/spikes/proj/out4.txt",
        description: 'Write "four" to out4.txt at the given path',
      },
      tool_use_id: "toolu_01Vacy5sxfXCG4uddygD2Hep",
    },
  },
  {
    atMs: 213649,
    event: "PermissionRequest",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PermissionRequest",
      tool_name: "Bash",
      tool_input: {
        command: "echo four > /tmp/orch-spike/spikes/proj/out4.txt",
        description: 'Write "four" to out4.txt at the given path',
      },
    },
  },
  {
    atMs: 232533,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "Use the Bash tool to run exactly: echo five > /tmp/orch-spike/spikes/proj/out5.txt  -- then reply done.",
    },
  },
  {
    atMs: 234112,
    event: "PreToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: {
        command: "echo five > /tmp/orch-spike/spikes/proj/out5.txt",
        description: 'Write "five" to out5.txt at the given path',
      },
      tool_use_id: "toolu_01K25WFFKhUAWSNGZVcpmuUP",
    },
  },
  {
    atMs: 234230,
    event: "PermissionRequest",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PermissionRequest",
      tool_name: "Bash",
      tool_input: {
        command: "echo five > /tmp/orch-spike/spikes/proj/out5.txt",
        description: 'Write "five" to out5.txt at the given path',
      },
    },
  },
  {
    atMs: 239723,
    event: "PostToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: {
        command: "echo five > /tmp/orch-spike/spikes/proj/out5.txt",
        description: 'Write "five" to out5.txt at the given path',
      },
      tool_use_id: "toolu_01K25WFFKhUAWSNGZVcpmuUP",
    },
  },
  {
    atMs: 240892,
    event: "Stop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
    },
  },
  {
    atMs: 286928,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "Call the wait_for_message tool with seconds=40, then reply with exactly what it returned.",
    },
  },
  {
    atMs: 288297,
    event: "PreToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PreToolUse",
      tool_name: "ToolSearch",
      tool_input: { query: "select:mcp__orchspk__wait_for_message", max_results: 5 },
      tool_use_id: "toolu_013zEGUAKry9pGUxaAhGrzHF",
    },
  },
  {
    atMs: 288370,
    event: "PostToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PostToolUse",
      tool_name: "ToolSearch",
      tool_input: { query: "select:mcp__orchspk__wait_for_message", max_results: 5 },
      tool_use_id: "toolu_013zEGUAKry9pGUxaAhGrzHF",
    },
  },
  {
    atMs: 289550,
    event: "PreToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PreToolUse",
      tool_name: "mcp__orchspk__wait_for_message",
      tool_input: { seconds: 40 },
      tool_use_id: "toolu_0188CSwgD8Q3wc6tqUjCCmK4",
    },
  },
  {
    atMs: 308958,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt: "Also reply with the word MANGO.",
    },
  },
  {
    atMs: 329777,
    event: "PostToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PostToolUse",
      tool_name: "mcp__orchspk__wait_for_message",
      tool_input: { seconds: 40 },
      tool_use_id: "toolu_0188CSwgD8Q3wc6tqUjCCmK4",
    },
  },
  {
    atMs: 331376,
    event: "Stop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
    },
  },
  {
    atMs: 383323,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "Call the wait_for_message tool once with seconds=170. When you get its result, reply with exactly what it returned.",
    },
  },
  {
    atMs: 385057,
    event: "PreToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PreToolUse",
      tool_name: "mcp__orchspk__wait_for_message",
      tool_input: { seconds: 170 },
      tool_use_id: "toolu_01Buia9kB78KKgSviJUFZoYB",
    },
  },
  {
    atMs: 505201,
    event: "PostToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PostToolUse",
      tool_name: "mcp__orchspk__wait_for_message",
      tool_input: { seconds: 170 },
      tool_use_id: "toolu_01Buia9kB78KKgSviJUFZoYB",
    },
  },
  {
    atMs: 506660,
    event: "Stop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [
        {
          id: "kmn50wbg2",
          type: "MCP task",
          status: "running",
          description: "orchspk/wait_for_message",
          server: "orchspk",
          tool: "wait_for_message",
        },
      ],
    },
  },
  {
    atMs: 555304,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "<task-notification>\n<task-id>kmn50wbg2</task-id>\n<status>completed</status>\n<summary>MCP task kmn50wbg2 (orchspk/wait_for_message) completed.</summary>\n<result>\nhello from orch\n</result>\n</task-notification>",
    },
  },
  {
    atMs: 556497,
    event: "Stop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
    },
  },
  {
    atMs: 575270,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "Call the wait_for_message tool once with seconds=200. When you get its result, reply with exactly what it returned.",
    },
  },
  {
    atMs: 576498,
    event: "PreToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PreToolUse",
      tool_name: "mcp__orchspk__wait_for_message",
      tool_input: { seconds: 200 },
      tool_use_id: "toolu_01FyJ3JUJa8vieL9NdeaLTjN",
    },
  },
  {
    atMs: 696698,
    event: "PostToolUse",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "PostToolUse",
      tool_name: "mcp__orchspk__wait_for_message",
      tool_input: { seconds: 200 },
      tool_use_id: "toolu_01FyJ3JUJa8vieL9NdeaLTjN",
    },
  },
  {
    atMs: 698164,
    event: "Stop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [
        {
          id: "k7fmm2ujt",
          type: "MCP task",
          status: "running",
          description: "orchspk/wait_for_message",
          server: "orchspk",
          tool: "wait_for_message",
        },
      ],
    },
  },
  {
    atMs: 723062,
    event: "SubagentStop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "SubagentStop",
      stop_hook_active: false,
      background_tasks: [
        {
          id: "k7fmm2ujt",
          type: "MCP task",
          status: "running",
          description: "orchspk/wait_for_message",
          server: "orchspk",
          tool: "wait_for_message",
        },
      ],
      agent_id: "a2ef72031bf62bf38",
      agent_type: "",
    },
  },
  {
    atMs: 723161,
    event: "SessionStart",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "SessionStart",
      source: "compact",
    },
  },
  {
    atMs: 776657,
    event: "UserPromptSubmit",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "UserPromptSubmit",
      prompt:
        "<task-notification>\n<task-id>k7fmm2ujt</task-id>\n<status>completed</status>\n<summary>MCP task k7fmm2ujt (orchspk/wait_for_message) completed.</summary>\n<result>\nhello from orch\n</result>\n</task-notification>",
    },
  },
  {
    atMs: 779251,
    event: "Stop",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "Stop",
      stop_hook_active: false,
      background_tasks: [],
    },
  },
  {
    atMs: 835088,
    event: "SessionEnd",
    payload: {
      session_id: "6f5a5f81-fabc-4bcc-ba64-3988c5ae2efb",
      transcript_path: "/home/u/.claude/projects/-spike/6f5a5f81.jsonl",
      hook_event_name: "SessionEnd",
      reason: "other",
    },
  },
];
