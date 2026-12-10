export type PromptCategory = "code" | "write" | "learn" | "work" | "life";

export interface SmithPrompt {
  id: string;
  category: PromptCategory;
  title: string;
  /** The text placed in the composer. Prompts ending in ":" expect the person to paste something after them. */
  text: string;
  /** Switch Smith to this mode when the prompt is picked. */
  mode?: "fast" | "deep" | "code";
}

export const PROMPT_CATEGORIES: { id: PromptCategory; label: string }[] = [
  { id: "code", label: "Code" },
  { id: "write", label: "Write" },
  { id: "learn", label: "Learn" },
  { id: "work", label: "Work" },
  { id: "life", label: "Life" },
];

export const SMITH_PROMPTS: SmithPrompt[] = [
  // Code
  {
    id: "code-webpage",
    category: "code",
    title: "Build a web page",
    text: "Build a beautiful, responsive landing page for a coffee shop as a single HTML file with modern CSS and a little JavaScript. Make it look polished on phones.",
    mode: "code",
  },
  {
    id: "code-app",
    category: "code",
    title: "Make a small app",
    text: "Build a to-do app as one HTML file. It should save tasks in the browser, let me edit and filter them, and work well on a phone.",
    mode: "code",
  },
  {
    id: "code-debug",
    category: "code",
    title: "Debug my code",
    text: "Find and fix the bug in this code, then explain what was wrong and how you fixed it:\n\n",
    mode: "code",
  },
  {
    id: "code-review",
    category: "code",
    title: "Review my code",
    text: "Review this code like a senior engineer. Point out bugs, security problems, performance issues and anything hard to maintain, then give me an improved version:\n\n",
    mode: "code",
  },
  {
    id: "code-explain",
    category: "code",
    title: "Explain code line by line",
    text: "Explain what this code does, step by step, as if I'm new to the language:\n\n",
    mode: "code",
  },
  {
    id: "code-tests",
    category: "code",
    title: "Write tests",
    text: "Write thorough unit tests for this code, including edge cases and failure cases:\n\n",
    mode: "code",
  },
  {
    id: "code-api",
    category: "code",
    title: "Design a REST API",
    text: "Design a REST API for a booking system. Give the endpoints, request and response shapes, error handling, and then implement it in TypeScript with Express.",
    mode: "code",
  },
  {
    id: "code-sql",
    category: "code",
    title: "Write a SQL query",
    text: "Write a SQL query for me. Here is my table structure and what I want to find:\n\n",
    mode: "code",
  },
  {
    id: "code-python",
    category: "code",
    title: "Python automation script",
    text: "Write and test a Python script that reads a CSV file, cleans the data, and prints a clear summary of it.",
    mode: "code",
  },
  {
    id: "code-convert",
    category: "code",
    title: "Convert to another language",
    text: "Convert this code to TypeScript, keeping the behaviour identical and using idiomatic style:\n\n",
    mode: "code",
  },
  {
    id: "code-regex",
    category: "code",
    title: "Write a regex",
    text: "Write a regular expression that matches the pattern below, explain each part, and show examples that match and don't match:\n\n",
    mode: "code",
  },
  {
    id: "code-game",
    category: "code",
    title: "Make a simple game",
    text: "Build a snake game as a single HTML file with a canvas, touch and keyboard controls, a score, and a restart button.",
    mode: "code",
  },

  // Write
  {
    id: "write-email",
    category: "write",
    title: "Professional email",
    text: "Write a clear, friendly, professional email about the following. Keep it short:\n\n",
  },
  {
    id: "write-rewrite",
    category: "write",
    title: "Polish my writing",
    text: "Improve this text so it's clearer and sounds natural. Keep my meaning and voice, and tell me what you changed:\n\n",
  },
  {
    id: "write-cover",
    category: "write",
    title: "Cover letter",
    text: "Write a strong, specific cover letter for this job. Here is the role and a summary of my experience:\n\n",
  },
  {
    id: "write-story",
    category: "write",
    title: "Short story",
    text: "Write a short story of about 600 words with a surprising ending. The theme is: ",
  },
  {
    id: "write-post",
    category: "write",
    title: "Social media post",
    text: "Write three versions of a social media post about the following, each with a different tone:\n\n",
  },
  {
    id: "write-summary",
    category: "write",
    title: "Summarise this",
    text: "Summarise the text below in five bullet points, then give me the single most important takeaway:\n\n",
  },

  // Learn
  {
    id: "learn-explain",
    category: "learn",
    title: "Explain like I'm new",
    text: "Explain this topic simply, with an everyday analogy and one real example: ",
  },
  {
    id: "learn-plan",
    category: "learn",
    title: "Study plan",
    text: "Make me a four-week study plan to learn the topic below. I have about an hour a day. Include what to practise each week:\n\n",
  },
  {
    id: "learn-quiz",
    category: "learn",
    title: "Quiz me",
    text: "Quiz me on this topic with ten questions, one at a time. Wait for my answer before the next one and correct me kindly: ",
  },
  {
    id: "learn-compare",
    category: "learn",
    title: "Compare options",
    text: "Compare these options in a clear table, then tell me which you would pick and why: ",
  },
  {
    id: "learn-news",
    category: "learn",
    title: "What's happening now",
    text: "Search the web and give me a short briefing on the most important news in technology this week, with sources.",
  },

  // Work
  {
    id: "work-plan",
    category: "work",
    title: "Project plan",
    text: "Turn this goal into a project plan with milestones, tasks, risks and a realistic timeline:\n\n",
  },
  {
    id: "work-meeting",
    category: "work",
    title: "Meeting notes to actions",
    text: "Turn these rough meeting notes into a clean summary, decisions made, and a list of action items with owners:\n\n",
  },
  {
    id: "work-idea",
    category: "work",
    title: "Business idea check",
    text: "Pressure-test this business idea. Who is it for, what could go wrong, how would it make money, and what is the cheapest way to test it?\n\n",
    mode: "deep",
  },
  {
    id: "work-interview",
    category: "work",
    title: "Interview practice",
    text: "Run a mock interview with me for the role below. Ask one question at a time, then give feedback on each answer:\n\n",
  },

  // Problem solving
  {
    id: "work-planday",
    category: "work",
    title: "Plan my day",
    text: "Plan my day. Ask me what I need to get done and how much time I have, then give me a realistic schedule with the most important task first and breaks included. Today I need to:\n\n",
  },
  {
    id: "work-stepbystep",
    category: "work",
    title: "Solve a problem step by step",
    text: "Walk me through solving this problem step by step. First check you understood it, then break it down, compare the options, and tell me exactly what to do first:\n\n",
    mode: "deep",
  },
  {
    id: "work-rootcause",
    category: "work",
    title: "Find the root cause",
    text: "Something isn't working. Help me find the real cause using the '5 whys' approach. Ask me questions one at a time, then give me the fix and how to stop it happening again. The problem is:\n\n",
    mode: "deep",
  },
  {
    id: "work-premortem",
    category: "work",
    title: "What could go wrong?",
    text: "Run a pre-mortem on my plan. Imagine it failed, list the most likely reasons, rank them by risk, and give me a simple way to prevent or handle each one. My plan is:\n\n",
    mode: "deep",
  },
  {
    id: "work-goal",
    category: "work",
    title: "Turn a goal into steps",
    text: "Turn this goal into small steps I can finish this week. Give me the very first action to take today, then a simple weekly plan, and tell me how I'll know I'm on track:\n\n",
  },
  {
    id: "work-checkmath",
    category: "work",
    title: "Check my working",
    text: "Check my working below line by line. Tell me if each step is right, point out any mistake, and show me the correct way to do it:\n\n",
    mode: "deep",
  },

  // Life
  {
    id: "life-trip",
    category: "life",
    title: "Plan a trip",
    text: "Plan a relaxed 3-day trip to the place below on a mid-range budget, with a day-by-day outline and local food to try: ",
  },
  {
    id: "life-meal",
    category: "life",
    title: "Weekly meal plan",
    text: "Make a simple weekly meal plan with a shopping list. Here is what I like and what I want to avoid:\n\n",
  },
  {
    id: "life-decide",
    category: "life",
    title: "Help me decide",
    text: "Help me think through a decision. Ask me the questions that matter, then lay out the trade-offs honestly. The decision is: ",
    mode: "deep",
  },
  {
    id: "life-gift",
    category: "life",
    title: "Gift ideas",
    text: "Suggest ten thoughtful gift ideas at different prices for this person:\n\n",
  },
];

