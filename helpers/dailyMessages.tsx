export interface DailyMessage {
  title: string;
  body: string;
}

export interface DailySlot {
  id: string;
  /** Lagos time (UTC+1) the notification goes out, in minutes after midnight. */
  minutes: number;
  label: string;
  messages: DailyMessage[];
}

/**
 * The five notifications a day, at 5:30 AM, 10:30 AM, 1:30 PM, 5:30 PM and 8:30 PM (Lagos time).
 * Each slot has its own list that rotates day by day, so people never get the same text two days in a row.
 * The very first morning message is the owner's own wording.
 */
export const DAILY_SLOTS: DailySlot[] = [
  {
    id: "morning",
    minutes: 5 * 60 + 30,
    label: "5:30 AM",
    messages: [
      { title: "Smith", body: "It's a new day. Get head to head with your tasks with Smith." },
      { title: "Good morning ☀️", body: "Tell Smith the three things that matter today and get a plan in seconds." },
      { title: "Fresh start", body: "Stuck on something? Describe it to Smith and break it into small steps." },
      { title: "Make today count", body: "One clear goal beats ten vague ones. Let Smith help you pick yours." },
      { title: "Rise and solve", body: "Got a problem on your mind? Smith can think it through with you, step by step." },
      { title: "Today's the day", body: "Your future self will thank you. Start with one task and let Smith help." },
      { title: "Plan it out", body: "Five minutes of planning saves hours. Ask Smith to plan your day." },
      { title: "Start strong", body: "The first hour sets the day. Ask Smith for a simple morning plan." },
      { title: "Good morning 🌅", body: "Snap a photo of a problem or a note and Smith will read it for you." },
      { title: "Focus mode", body: "Tell Smith what you want done by tonight and get a realistic plan." },
      { title: "Another day, another win", body: "Open Smith, pick one task and get head to head with it." },
      { title: "Good morning from Smith", body: "Your assistant is up and ready. What are we tackling today?" },
    ],
  },
  {
    id: "midmorning",
    minutes: 10 * 60 + 30,
    label: "10:30 AM",
    messages: [
      { title: "Quick win time", body: "Pick the smallest task you've been avoiding. Smith will help you start it now." },
      { title: "Halfway to lunch", body: "How's the to-do list? Tell Smith what's left and re-plan the day." },
      { title: "Beat the to-do list", body: "Dump everything on your mind into Smith and get it sorted by priority." },
      { title: "Need a fresh idea?", body: "Smith can brainstorm names, plans and solutions with you in seconds." },
      { title: "Write better today", body: "Messages, posts, letters. Share a rough draft and Smith will polish it." },
      { title: "Stuck? Ask Smith", body: "Describe the problem in a sentence. Smith will help you find the next step." },
      { title: "Code and create", body: "Building something today? Smith can write, fix and explain your code." },
      { title: "Brain boost", body: "Explain it simply, solve it step by step, or check your work. Smith is ready." },
      { title: "Keep the momentum", body: "One task done builds the next. What's on your list now?" },
      { title: "Big task?", body: "Share it and Smith will split it into steps you can finish today." },
      { title: "Make a decision", body: "Torn between two options? Smith will lay out the trade-offs honestly." },
      { title: "Smith is online", body: "Ready when you are. Ask anything, from homework to hard decisions." },
    ],
  },
  {
    id: "afternoon",
    minutes: 13 * 60 + 30,
    label: "1:30 PM",
    messages: [
      { title: "Afternoon check-in", body: "Take a breath. Tell Smith what's left and plan a strong finish." },
      { title: "Learn something", body: "Spend ten minutes learning a new skill. Smith can quiz you as you go." },
      { title: "Study smarter", body: "Paste your notes and Smith will turn them into a quiz for you." },
      { title: "Think it through", body: "Smith won't just answer. It will help you reason through the hard parts." },
      { title: "Check your work", body: "Not sure your answer is right? Ask Smith to verify it step by step." },
      { title: "Lunch-break idea", body: "Got ten minutes? Ask Smith something you've always wondered about." },
      { title: "Don't lose focus", body: "The afternoon slump is real. Pick one thing and let Smith help you finish it." },
      { title: "Plan B, ready", body: "Worried something could go wrong? Smith can plan for it with you." },
      { title: "Draft it fast", body: "Emails, reports, messages. Tell Smith the point and get a draft in seconds." },
      { title: "Stuck on a problem?", body: "Smith can help you find the real cause, not just the symptom." },
      { title: "Smith says", body: "Small steps, big results. Tell Smith your goal and get the next three steps." },
      { title: "Good afternoon", body: "Your assistant is ready for round two. What's next?" },
    ],
  },
  {
    id: "evening",
    minutes: 17 * 60 + 30,
    label: "5:30 PM",
    messages: [
      { title: "Wrap up the day", body: "Tell Smith what you got done and what's left. Plan tomorrow in a minute." },
      { title: "Finish strong", body: "One last task before you rest? Smith can help you close it out." },
      { title: "Evening reflection", body: "What went well today? Share it with Smith and plan an even better tomorrow." },
      { title: "Prep for tomorrow", body: "Spend two minutes with Smith to set up tomorrow's top three tasks." },
      { title: "Learn before dinner", body: "Ask Smith to explain one thing you didn't understand today." },
      { title: "Unload your mind", body: "Too many thoughts? Tell Smith and get them sorted into a simple list." },
      { title: "Need to write something?", body: "Smith can draft that message, post or letter before the day ends." },
      { title: "Good evening", body: "Smith is here if you need a hand with anything before you switch off." },
      { title: "Check in with yourself", body: "Tell Smith how your day went and get one idea to make tomorrow easier." },
      { title: "Plan your week", body: "Take five minutes with Smith to map out what matters this week." },
      { title: "Homework time?", body: "Snap a photo of a question and Smith will walk you through it." },
      { title: "Smith says", body: "You did what you could today. Let's set up tomorrow to go even better." },
    ],
  },
  {
    id: "night",
    minutes: 20 * 60 + 30,
    label: "8:30 PM",
    messages: [
      { title: "Plan tomorrow tonight", body: "Tell Smith your top three tasks and wake up with a clear plan." },
      { title: "Good night", body: "Before you rest, ask Smith to help you set tomorrow's priorities." },
      { title: "Quiet-time learning", body: "Curious about something? Ask Smith and learn it in five minutes." },
      { title: "Clear your head", body: "Write down what's worrying you. Smith will help you sort it into next steps." },
      { title: "End the day well", body: "Celebrate one win from today, then let Smith plan the next." },
      { title: "Tomorrow's checklist", body: "Give Smith your tasks and get a tidy checklist ready for the morning." },
      { title: "Evening idea", body: "Have a project in mind? Brainstorm it with Smith before bed." },
      { title: "Review and rest", body: "Not sure you got it right today? Ask Smith to review your work." },
      { title: "Rest well", body: "Big day tomorrow? Smith can help you prepare in a few minutes." },
      { title: "Last thought", body: "One question left on your mind? Ask Smith and sleep easy." },
      { title: "Goodnight from Smith", body: "Thanks for today. See you in the morning for a fresh start." },
      { title: "Set a goal", body: "Tell Smith one goal for tomorrow and get the first step ready." },
    ],
  },
];

/** The slot closest to a time of day, in minutes after midnight. */
export function slotForMinutes(minutes: number): number {
  let best = 0;
  let bestDiff = Infinity;
  DAILY_SLOTS.forEach((s, i) => {
    const diff = Math.abs(s.minutes - minutes);
    if (diff < bestDiff) {
      best = i;
      bestDiff = diff;
    }
  });
  return best;
}

/** The message for a slot, on the nth day that slot has been sent. */
export function dailyMessageFor(slot: number, runNumber: number): { index: number; message: DailyMessage } {
  const list = DAILY_SLOTS[Math.max(0, Math.min(DAILY_SLOTS.length - 1, slot))].messages;
  const index = ((runNumber % list.length) + list.length) % list.length;
  return { index, message: list[index] };
}

