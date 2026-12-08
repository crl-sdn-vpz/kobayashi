import type { RoundType } from "@kobayashi/protocol";

const EXTENSIONS: Record<string, string> = {
  python: "py",
  typescript: "ts",
  javascript: "js",
  java: "java",
  go: "go",
  cpp: "cpp",
  csharp: "cs",
  rust: "rs",
  kotlin: "kt",
  swift: "swift",
  ruby: "rb",
  php: "php",
};

/**
 * Every user-facing string and the speech locale, in one place, so another language can be added
 * later (KICKOFF: English only in v1).
 */
export const LOCALE = "en-US";

const ROUND_WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

export const strings = {
  brand: "KOBAYASHI",
  header: {
    home: "Kobayashi home",
    where: "Where you are",
    stubs: "stubs",
    loop: "your loop",
    verdict: (n: number) => `round ${n} · verdict`,
    rounds: "Rounds",
    actions: "Session actions",
    short: {
      questionnaire: "talk",
      coding: "code",
      whiteboard: "design",
      behavioural: "chat",
      assessment: "test",
    } satisfies Record<RoundType, string>,
  },
  verdict: { PASS: "PASS", REJECTED: "NOT YET" } as const,
  connection: {
    starting: "Claude is starting · you can fill in the briefing",
    listening: "Claude idle · waiting for you · no tokens used",
    working: "Claude working · using tokens",
    stopped: "Session ended · Claude stopped · no tokens used",
    offline: "Not connected · reconnecting…",
    shutdownTitle: "Kobayashi has stopped.",
    shutdownLead:
      "Claude has exited, so nothing is running and no tokens are being used. Your sessions are saved. You can close this tab; run kobayashi again to continue.",
    turns: (n: number) => `${n} Claude ${n === 1 ? "turn" : "turns"}`,
    turnsHelp:
      "Each turn is one time Claude was woken to act: by your briefing, a plan request, an answer or the clock. Claude uses no tokens while it waits for you. For exact token use and cost, run /usage in Claude Code.",
    endSession: "End session",
    endSessionConfirm:
      'End the Kobayashi session? Claude stops and uses no more tokens. Your sessions stay saved; to continue later, say "continue Kobayashi" in Claude Code.',
    endAppConfirm:
      "End the session? Kobayashi and Claude stop, and no more tokens are used. Your sessions stay saved; run kobayashi again to continue.",
    ended:
      'Session ended. Claude has stopped and uses no tokens. To continue, say "continue Kobayashi" in Claude Code.',
  },
  home: {
    issue: "a practice zine for engineers who want the job",
    waiting: (round: number) => `round ${ROUND_WORDS[round] ?? round} is waiting.`,
    planWaiting: "your plan is waiting.",
    continueLead: (name: string, done: number, planned: number) =>
      `${name}. ${done} of ${planned} rounds done. Pick up where you left off: Kobi remembers.`,
    continue: "continue →",
    note: "← you've got this. probably.",
    firstTitle: "practise the interview before the interview.",
    firstLead:
      "Kobi, your interviewer, runs a real loop with you: timed rounds, out loud, with code and a whiteboard. Every round ends in PASS or NOT YET, with the evidence.",
    poison: "— PICK YOUR POISON —",
    warmup: ["① quick warm-up", "one round, 15 minutes, no prep."],
    presets: ["② a preset loop", "written by people & AI. steal one."],
    jobPost: ["③ paste a job post", "Kobi guesses the loop that company runs."],
    firstHint: "↑ psst. first time? start with ①",
    stubs: "the stubs",
    stubsHint: "(newest first · press / to search)",
    open: "open",
    done: "done",
    search: "Search company, role or level",
    archive: (n: number) => `archive (${n})`,
    backToStubs: "← back to the stubs",
    archiveTitle: "the archive",
    admit: "ADMIT ONE",
    rounds: (done: number, planned: number) =>
      planned === 0 ? "no plan yet" : `${done} of ${planned} rounds`,
    tries: (n: number) => `${n} tries, folded into one stub`,
    menu: (name: string) => `More actions for ${name}`,
    practiseSame: "practise again · same questions",
    practiseNew: "practise again · new questions",
    startOver: "start over with a new plan",
    archiveIt: "archive",
    restore: "restore",
    more: (n: number) => `show ${n} more`,
    noMatch: "nothing matches. try a company or a role.",
    empty: "no stubs yet. your first interview prints one here.",
    footer: "printed locally · runs on Claude today · other models next",
  },
  briefing: {
    back: "← back",
    title: "paste it. we'll read it.",
    lead: "The job post is the best brief: Kobi builds the loop that company is likely to run. No post? List what you want to practise as topics.",
    jd: "the job post",
    jdPlaceholder: "Paste the whole job post here: title, team, stack, what you'll do.",
    job: "① the job",
    role: "the role",
    company: "the company (optional: Kobi researches its loop)",
    companyPlaceholder: "Ledgerly",
    topics: "② topics to test",
    topicsHelp: "Type a topic and press Enter. With a job post, topics are optional.",
    foundHelp: "Dashed ones are in the post: tap to make them a focus.",
    newTopic: "+ topic",
    seniority: "③ how senior",
    seniorities: ["Junior", "Mid", "Senior", "Staff", "Principal"],
    addTopic: (t: string) => `Add ${t} as a topic`,
    removeTopic: (t: string) => `Remove ${t}`,
    kobiWaiting: "waiting for a job post…",
    kobiFound: (n: number) =>
      n === 0 ? "reading… nothing I know yet." : `reading… ${n} things worth asking about.`,
    more: "more: known questions, study links and files",
    known: "Known questions, scenarios or challenges · one per line",
    links: "study links",
    addLink: "+ Add link",
    removeLink: "Remove link",
    resources: "Study material · PDF, Markdown or text, up to 3 files of 10 MB",
    attach: "+ attach study files",
    removeFile: (name: string) => `Remove ${name}`,
    fileTooBig: (name: string) => `${name} is over 10 MB`,
    fileType: (name: string) => `${name}: only PDF, Markdown (.md) or text (.txt) files`,
    tooManyFiles: "Up to 3 files",
    resourcesNote:
      "Claude reads them to plan, and the plan lists them. Starting over keeps the original's files.",
    pace: "pace",
    paces: {
      relaxed: ["Relaxed", "Take as long as you need before you answer."],
      realistic: [
        "Realistic",
        "Start answering within 5 seconds of each question, as in a real interview.",
      ],
    },
    submit: "build my loop →",
    saved: "Saved as a reusable session.",
    copyNote: (name: string) =>
      `Starting over from "${name}". Change anything you like, then generate a new plan. The original session stays as it is, and its company research is reused.`,
    copyCancel: "Clear",
  },
  plan: {
    session: (company: string | null, role: string) =>
      `SESSION · ${company ? `${company.toUpperCase()} · ` : ""}${role.toUpperCase()}`,
    title: (n: number) => `your loop: ${n} ${n === 1 ? "round" : "rounds"}.`,
    building: "Building your loop…",
    buildingLead:
      "Claude is reading your briefing and designing the rounds. Research on a named company can take a few minutes.",
    steps: {
      briefing: "Briefing saved",
      research: "Researching the company's process",
      plan: "Designing the rounds and signals",
    },
    stepsDone: { research: "Company process researched", plan: "Plan proposed" },
    elapsed: "ELAPSED",
    activity: "ACTIVITY",
    revising: "Revising the plan…",
    classification: "CLASSIFICATION:",
    company: "COMPANY:",
    rounds: "ROUNDS:",
    totalTime: "TOTAL TIME:",
    source: "SOURCE:",
    sources: {
      official: "Official process",
      reconstruction: "Reconstruction",
      generic: "Generic loop",
    },
    signals: "Signals",
    mustHave: "must-have",
    niceToHave: "nice to have",
    start: "Start round →",
    upNext: "UP NEXT",
    notAvailable: "NOT AVAILABLE YET",
    stacks: {
      react: "React",
      typescript: "TypeScript",
      express: "Express",
      python: "Python (FastAPI)",
    },
    challenge: {
      preparing: "PREPARING THE PROBLEM…",
      ready: "PROBLEM READY",
      example: "PROBLEM READY",
    },
    proposed: "PROPOSED PLAN",
    accept: "Accept plan",
    changeLabel: "Or ask for changes",
    changePlaceholder: "e.g. make the first round 30 minutes and add a question on queues",
    sendChange: "Send request",
    changeSent: "Sent. The interviewer is revising the plan.",
    micNote: "Starting a round asks for your microphone.",
  },
  coding: {
    header: (n: number, title: string) =>
      `ROUND ${String(n).padStart(2, "0")} · ${title.toUpperCase()} · CODE + VOICE`,
    checkpoints: (n: number) => (n === 0 ? "NO CHECKPOINT YET" : `CHECKPOINTS · ${n}`),
    end: "Submit and end",
    endConfirm:
      "Submit your code and end this round now? The interviewer will review the code as it is and decide the verdict.",
    problem: "THE PROBLEM",
    noProblem: "The interviewer is about to describe the problem.",
    nudgeNote: (min: number) =>
      `Explain your code at checkpoints as you go. After ${min} minutes without one, the interviewer asks for one.`,
    fileName: (lang: string) => `solution.${EXTENSIONS[lang] ?? "txt"}`,
    languages: {
      python: "Python",
      typescript: "TypeScript",
      javascript: "JavaScript",
      java: "Java",
      go: "Go",
      cpp: "C++",
      csharp: "C#",
      rust: "Rust",
      kotlin: "Kotlin",
      swift: "Swift",
      ruby: "Ruby",
      php: "PHP",
    } as Record<string, string>,
    noCheckpointYet: (min: number) => `No checkpoint yet · ${min} min in`,
    sinceCheckpoint: (min: number) => `Last checkpoint ${min} min ago`,
    selectHint: "Select lines to explain one piece, or explain the whole file.",
    selected: (r: { startLine: number; endLine: number }) =>
      r.startLine === r.endLine
        ? `Line ${r.startLine} selected`
        : `Lines ${r.startLine}–${r.endLine} selected`,
    checkpointPiece: "Checkpoint: explain this piece",
    checkpointAll: "Checkpoint: explain my code",
    explainNow: (r: { startLine: number; endLine: number } | null) =>
      `Checkpoint on ${r ? (r.startLine === r.endLine ? `line ${r.startLine}` : `lines ${r.startLine}–${r.endLine}`) : "the whole file"}: hold Ctrl+Space and explain it.`,
    sendSilently: "Send without explaining",
    autocomplete: "Autocomplete",
    autocompleteHelp:
      "Suggestions while you type: full for TypeScript and JavaScript, built-ins and common methods for Python, words in the file for other languages. Many interviews don't allow it; the interviewer is told when it's on and doesn't count it against you.",
    quietSoon: (min: number, s: number) =>
      `Quiet for ${min} min. Think aloud: the interviewer will ask what you're doing in ${s}s.`,
    quietNow: "The interviewer is about to check in. Talk them through what you're doing.",
    cancel: "Cancel",
    now: "INTERVIEWER · NOW",
    hold: "Hold Ctrl+Space to talk (Space outside the editor)",
    talking: "Listening… release to finish this part",
    checkpointLabel: (r: { startLine: number; endLine: number } | null) =>
      `CHECKPOINT · ${r ? (r.startLine === r.endLine ? `LINE ${r.startLine}` : `LINES ${r.startLine}–${r.endLine}`) : "WHOLE FILE"}`,
    editorLoading: "Loading the editor…",
    editorFailed: "The code editor failed to load. Reload the page.",
  },
  board: {
    header: (n: number, title: string) =>
      `ROUND ${String(n).padStart(2, "0")} · ${title.toUpperCase()} · BOARD + VOICE`,
    noProblem: "The interviewer is about to describe the problem.",
    agreed: "Requirements you agreed with the interviewer:",
    loading: "Loading the whiteboard…",
    selectHint: "Select shapes to explain one region, or explain the whole board.",
    selected: (names: string[]) => `Region selected: ${names.join(", ")}`,
    checkpointRegion: "Checkpoint: explain this region",
    checkpointAll: "Checkpoint: explain the board",
    explainNow: (names: string[]) =>
      `Checkpoint on ${names.length ? names.join(", ") : "the whole board"}: hold Space and explain it.`,
    hold: "Hold Space to talk (Ctrl+Space while typing a label)",
    regionLabel: (names: string[] | null) =>
      `CHECKPOINT · ${names?.length ? names.join(", ").toUpperCase() : "WHOLE BOARD"}`,
    seesTitle: "WHAT THE INTERVIEWER SEES",
    sees: "At each checkpoint: a picture of the region and the board as text (boxes, labels, connections, notes). Moving shapes around is not a change.",
    endConfirm:
      "Submit your board and end this round now? The interviewer will review the design as it is and decide the verdict.",
  },
  round: {
    header: (n: number, title: string) =>
      `ROUND ${String(n).padStart(2, "0")} · ${title.toUpperCase()} · VOICE`,
    question: (n: number) => `QUESTION ${n}`,
    end: "End round",
    endingButton: "Ending…",
    endingCard:
      "Round over. The clock is stopped and the interviewer is writing your verdict and feedback. The debrief opens here when it's ready.",
    writingVerdict: "INTERVIEWER · WRITING YOUR VERDICT",
    endConfirm:
      "End this round now? The interviewer will decide the verdict from what you said so far.",
    speaking: "INTERVIEWER · SPEAKING",
    listening: "INTERVIEWER · LISTENING",
    thinking: "INTERVIEWER · THINKING",
    waitingFirst: "The interviewer is about to start.",
    nextHint: "The next question appears only after you answer this one.",
    hold: "Hold Space to answer",
    window: (s: number) => `Start answering · ${s}s`,
    startedAfter: (s: string) => `started after ${s}`,
    holdButton: "Hold to answer",
    talking: "Listening… release Space when you finish this part",
    sendingIn: (s: number) =>
      `Sending in ${s}s · Space to keep talking · Enter to send now · Esc to discard`,
    repeat: "Repeat the question",
    transcript: "TRANSCRIPT",
    you: "YOU",
    interviewer: "INTERVIEWER",
    followUp: "FOLLOW-UP",
    privacyLocal: "Speech recognition runs on this device.",
    privacyRemote: "Speech recognition: Chrome sends your audio to Google to transcribe it.",
    noSpeech: "This browser has no speech recognition. Use Chrome.",
    micDenied: "Microphone access was refused. Allow it for this page and reload.",
  },
  project: {
    files: "FILES",
    tests: "TESTS YOU CAN RUN",
    newFile: "+ New file",
    newFileName: "New file path",
    badName: "Use a path under src/, e.g. src/useUsers.ts",
    exists: "That file already exists",
    delete: (path: string) => `Delete ${path}`,
    deleteConfirm: (path: string) => `Delete ${path}? This can't be undone.`,
    readOnly: "READ-ONLY",
    selectHint: "Select lines to explain one piece, or explain the open file.",
    checkpointFile: "Checkpoint: explain this file",
    explainNow: (file: string, r: { startLine: number; endLine: number } | null) =>
      `Checkpoint on ${r ? (r.startLine === r.endLine ? `line ${r.startLine} of ${file}` : `lines ${r.startLine}–${r.endLine} of ${file}`) : file}: hold Ctrl+Space and explain it.`,
    preview: "Preview",
    outputTab: "Output",
    running: "Running…",
    scriptHint: (entry: string) => `Press Run to run ${entry} and see what it prints.`,
    exitCode: (code: number) => `Exited with code ${code}`,
    scriptTimedOut: "Stopped after 10 seconds: look for a loop that never ends.",
    noOutput: "(nothing printed)",
    testsTab: (run: { built: boolean; tests: { passed: boolean }[] } | null) =>
      !run
        ? "Tests"
        : !run.built
          ? "Tests · build failed"
          : `Tests · ${run.tests.filter((t) => t.passed).length}/${run.tests.length}`,
    run: "▶ Run",
    building: "Building…",
    test: "Run tests",
    testing: "Testing…",
    previewHint: "Press Run to see your app. Its requests go to a mock of the API in the problem.",
    testsHint:
      "Run tests checks your code against the visible tests. The interviewer also runs hidden tests at the end.",
    buildFailed: "DOES NOT BUILD",
    timedOut: "The tests did not finish in time: look for a loop that never ends.",
    output: "OUTPUT",
  },
  integrity: {
    title: "INTEGRITY REPORT",
    declare: "I used no outside help in this round (no search, no AI, no notes).",
    declareLater: "Not declared yet:",
    pastesLive: (n: number) =>
      n === 0 ? "typed by hand · 0 pastes" : `${n} ${n === 1 ? "paste" : "pastes"}`,
    focus: (losses: number, awayMs: number) =>
      losses === 0
        ? "Window in focus for the whole round"
        : `Left the page ${losses} ${losses === 1 ? "time" : "times"}, ${Math.max(1, Math.round(awayMs / 1000))} s in all`,
    pastes: (n: number, chars: number) =>
      n === 0 ? "0 pastes" : `${n} ${n === 1 ? "paste" : "pastes"}, ${chars} characters`,
    bursts: (n: number) => `${n} typing ${n === 1 ? "burst" : "bursts"} far above hand speed`,
    runs: (tests: number, previews: number) =>
      `Ran the tests ${tests} ${tests === 1 ? "time" : "times"} and the code ${previews} ${previews === 1 ? "time" : "times"}`,
    silent: (n: number) =>
      `${n} long ${n === 1 ? "answer" : "answers"} after a silence of 30 s or more`,
    declared: "Self-declared: no outside help",
    notDeclared: "No self-declaration",
    note: "Reported for you, never part of the verdict.",
  },
  prep: {
    before: (n: number) => `BEFORE ROUND ${String(n).padStart(2, "0")}`,
    waiting: "Claude writes tips for this round once the plan is accepted.",
    resources: "RESOURCES",
    upload: "your upload",
    retry: (n: number) => `Retry round ${String(n).padStart(2, "0")} →`,
  },
  practise: {
    which: "Questions:",
    same: "Same questions",
    sameHelp:
      "The interviewer asks the same main questions as last time, so you can practise answering them better.",
    new: "New questions",
    newHelp: "Same plan and signals, different questions.",
    cancel: "Cancel",
    round: "Practise again",
    loop: "Practise the whole loop again",
    loopHelp:
      "A fresh copy of this session with the same plan: no new planning, so no tokens until you start a round.",
  },
  presets: {
    title: "contents",
    lead: "Loops already designed, by people or by AI. Pick one and Kobi follows its script: fixed questions, free follow-ups. It only judges your answers.",
    filter: "Filter presets",
    all: "all",
    search: "search presets",
    none: "nothing here yet. try another filter.",
    rounds: (n: number) => `${n} ${n === 1 ? "round" : "rounds"}`,
    by: (a: { kind: "human" | "ai"; checked: string | null }) =>
      a.kind === "human" ? "by a human" : a.checked ? "by AI, checked" : "by AI",
    byLine: (a: { kind: "human" | "ai"; name: string; checked: string | null }) =>
      `${a.kind === "human" ? `Written by ${a.name}` : `Drafted by ${a.name} (AI)`}${a.checked ? ` · checked ${a.checked}` : " · not checked by a person yet"}`,
    preview: "— PREVIEW —",
    scripted: (n: number) => `${n} fixed ${n === 1 ? "question" : "questions"}`,
    scriptNote:
      "Questions stay hidden until the round. Coding problems are written for you when you start.",
    company: "practising for a company? (optional)",
    use: "use this loop →",
    kobi: "pick one. I'll stick to the script.",
  },
  warmup: {
    title: "one round. fifteen minutes.",
    lead: "No job post, no prep. Pick what to practise and Kobi runs a short round on it. The verdict counts all the same.",
    pick: "what to practise",
    pickHelp: "Up to three. Or write your own.",
    topics: [
      "JavaScript",
      "TypeScript",
      "React",
      "Node.js",
      "Python",
      "SQL",
      "system design",
      "data structures",
      "behavioural",
    ],
    custom: "+ your own",
    role: "your role (optional)",
    defaultRole: "Software Engineer",
    submit: "plan my warm-up →",
    note: "Kobi plans it in a few seconds.",
    kobiWaiting: "pick one. any one.",
    kobiReady: "ooh. good choice.",
  },
  lobby: {
    back: "← not yet",
    title: "say something.",
    lead: "Before the clock starts: talk for a second. If the bars move, Kobi can hear you. Your browser asks for the microphone now, never in the middle of an answer.",
    mic: {
      asking: "asking your browser for the microphone…",
      ready: "the bars move when you talk. good.",
      denied:
        "the microphone is blocked. Allow it for this page (the icon in the address bar), then try again.",
    },
    retry: "try again",
    expect: (n: number) => `— ROUND ${String(n).padStart(2, "0")} · WHAT TO EXPECT —`,
    minutes: (n: number) => `${n} minutes. Kobi keeps time; you never have to.`,
    runnable: "A small project you can run and test as often as you like.",
    reading: "Code to write and talk through; it does not run in this round.",
    board: "A whiteboard: draw, then explain a part or the whole.",
    think: "Think out loud. Kobi waits while you talk: hold Space to answer.",
    evidence: "Every verdict comes with the evidence, quoted.",
    kobiWaiting: '"one sec, finding your microphone."',
    kobiReady: '"I can hear you. Ready when you are."',
    start: "I'm ready. start the clock →",
  },
  starting: {
    round: (n: number) =>
      `Starting round ${n}. Claude is preparing the interviewer; the round opens here in a moment.`,
    button: "Starting…",
  },
  debrief: {
    header: (n: number, title: string) =>
      `ROUND ${String(n).padStart(2, "0")} · ${title.toUpperCase()} · VERDICT`,
    used: (used: string, planned: string) => [used, `OF ${planned} USED`] as const,
    signals: "SIGNALS AND EVIDENCE",
    met: "MET",
    notMet: "NOT MET",
    niceToHave: "· nice to have",
    practise: "PRACTISE NEXT",
    practiseBefore: (n: number) => `PRACTISE BEFORE ROUND ${String(n).padStart(2, "0")}`,
    retryNew: "Retry with a new problem",
    retrySame: "or with the same questions",
    strong: "A STRONG ANSWER COVERS",
    pace: "PACE",
    medianStart: "median time to start",
    missedStarts: (n: number) => `${n} missed ${n === 1 ? "start" : "starts"}`,
    next: (n: number, title: string) => `Next: Round ${String(n).padStart(2, "0")} · ${title} →`,
    back: "Back to the plan",
    endedBy: {
      time_up: "Ended when time ran out",
      interviewer: "Ended by the interviewer",
      candidate: "Ended by you",
    },
  },
} as const;
