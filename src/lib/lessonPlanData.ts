// VA Academy Lesson Plan: Carol's curriculum blueprint (from the "VA Academy Lesson Plan" handoff, part 2.2).
// The lesson content lives here, in its own file, so no existing data is touched. What Carol changes
// (status, owner, notes, asset link, lessons she adds) is saved separately (academy_lessons table / demo store).
//
// Content rules for everything members see: VA Academy is 100% free and for Filipinos only; no income figures,
// rates or job promises; never mention referral payouts; don't name clients. The Katam-Bray portal was a
// reference for structure only; these lessons are Remote Army's own.

export type Stage = 'Start Here' | 'Get Hired' | 'Thrive' | 'Level Up' | 'All stages';
export type LessonStatus = 'Not Started' | 'Drafting' | 'In Review' | 'Published';
export type LessonFormat = 'Video' | 'Guide' | 'Template' | 'Interactive Tool' | 'Worksheet' | 'Live Session' | 'Bot Practice';
export type Audience = 'Beginner' | 'Intermediate' | 'Beginner + Intermediate';
export type Owner = 'Carol' | 'Guest' | 'AI-assisted';

export const STAGES: Stage[] = ['Start Here', 'Get Hired', 'Thrive', 'Level Up', 'All stages'];
export const STATUSES: LessonStatus[] = ['Not Started', 'Drafting', 'In Review', 'Published'];
export const FORMATS: LessonFormat[] = ['Video', 'Guide', 'Template', 'Interactive Tool', 'Worksheet', 'Live Session', 'Bot Practice'];
export const AUDIENCES: Audience[] = ['Beginner', 'Intermediate', 'Beginner + Intermediate'];
export const OWNERS: Owner[] = ['Carol', 'Guest', 'AI-assisted'];

export interface LessonOutlineStep { step: number; title: string; minutes?: number; detail?: string }
export interface LessonBrief {
  objective: string;
  outline: LessonOutlineStep[];
  talkingPoints: string[];
  demoIdeas: string[];
  memberActivity: string;
  quickCheck?: string[];
  recommendedFormat: string;
  presentationNotes?: string;
  assetChecklist: string[];
  resources?: string[];
  relatedLessons?: string[];
}
export interface Lesson {
  id: string;
  sectionId: string;
  stage: Stage;
  /** Other stages the lesson also belongs to (e.g. "Start Here / Level Up"). */
  alsoStages?: Stage[];
  title: string;
  format: LessonFormat;
  audience: Audience;
  estimatedMinutes?: number;
  status: LessonStatus;
  owner: Owner;
  assetUrl?: string;
  notes?: string;
  order: number;
  brief: LessonBrief;
  /** Added by Carol on the page (not part of the seed). */
  custom?: boolean;
  /** Carol has edited the lesson's content on the page. */
  edited?: boolean;
  updatedAt?: string;
}
export interface Section { id: string; title: string; order: number; description: string; inspiredBy: string; prefix: string }

export const SECTIONS: Section[] = [
  { id: 'ai-bots', prefix: 'AB', order: 1, title: 'AI Bots & Interactive Practice Tools', inspiredBy: '/ai-bot-prompt-library',
    description: 'Practice partners: free AI prompts members use with free ChatGPT, Claude or Gemini accounts. Building custom bots is optional and can come later.' },
  { id: 'roadmaps', prefix: 'RM', order: 2, title: 'Roadmaps & 4-Stage Learning Path', inspiredBy: '/start-here, /get-hired, /thrive, /level-up, /road-finder',
    description: 'The four stages (Start Here → Get Hired → Thrive → Level Up), the road map and finding your starting point.' },
  { id: 'plan-30', prefix: 'P30', order: 3, title: '30-Day Launch Plan', inspiredBy: '/30-day-plan',
    description: 'About 2–3 hours a day. Each day ends with a deliverable.' },
  { id: 'niche', prefix: 'NQ', order: 4, title: 'Niche Quiz & Niche Explorer', inspiredBy: '/niche-quiz, /niche-learning-hub',
    description: 'Understand niches, match strengths to niche families, compare and choose one, then test it.' },
  { id: 'learning-hub', prefix: 'LH', order: 5, title: 'Learning Hub', inspiredBy: '/niche-learning-hub, /guides',
    description: 'Core VA skills, free courses and role skill tracks.' },
  { id: 'career-kit', prefix: 'CK', order: 6, title: 'Career Kit', inspiredBy: '/va-career-kit, /apply-here',
    description: 'Get hired, stay safe and get paid: resume, profiles, portfolio, applications, interviews, scams and agreements.' },
  { id: 'ai-lab', prefix: 'AI', order: 7, title: 'AI Ready Lab', inspiredBy: '/ai-ready-lab',
    description: 'AI basics, prompting, everyday AI tasks, simple automations and AI ethics.' },
  { id: 'templates', prefix: 'TG', order: 8, title: 'Templates & Guides', inspiredBy: '/free-templates, /guides, /codes-for-efficiency',
    description: 'Walkthroughs of VA Academy templates and guides.' },
  { id: 'tools', prefix: 'TT', order: 9, title: 'Tool Tutorials', inspiredBy: '/tool-tutorials',
    description: 'Use each tool confidently for client work.' },
  { id: 'equipment', prefix: 'EQ', order: 10, title: 'Equipment & Home-Office Readiness', inspiredBy: '/equipment-guide-2026',
    description: 'Device, internet, power backup, audio and video, workspace and safe buying.' },
];

// ---------- helpers to keep the lessons below short ----------

type Step = string | [string, number];
interface B {
  objective: string; outline: Step[]; talk?: string[]; demo?: string[]; activity: string; quick?: string[];
  rec?: string; notes?: string; assets: string[]; resources?: string[];
}
const sectionOf = (id: string) => SECTIONS.find((s) => id.startsWith(`${s.prefix}-`))!.id;
const orderIn: Record<string, number> = {};
const FORMAT_OF: [RegExp, LessonFormat][] = [[/^bot/i, 'Bot Practice'], [/^interactive/i, 'Interactive Tool'], [/^worksheet/i, 'Worksheet'], [/^template/i, 'Template'],
  [/^guide/i, 'Guide'], [/^live/i, 'Live Session'], [/^video/i, 'Video']];

function L(id: string, stage: string, title: string, format: string, audience: Audience, minutes: number | undefined, b: B): Lesson {
  const sectionId = sectionOf(id);
  const stages = stage.split('/').map((s) => s.trim()) as Stage[];
  const fmt = FORMAT_OF.find(([re]) => re.test(format))?.[1] ?? 'Video';
  return {
    id, sectionId, stage: stages[0], ...(stages.length > 1 ? { alsoStages: stages.slice(1) } : {}), title, format: fmt, audience,
    ...(minutes ? { estimatedMinutes: minutes } : {}), status: 'Not Started', owner: 'Carol', order: (orderIn[sectionId] = (orderIn[sectionId] ?? 0) + 1),
    brief: {
      objective: b.objective,
      outline: b.outline.map((s, i) => (typeof s === 'string' ? { step: i + 1, title: s } : { step: i + 1, title: s[0], minutes: s[1] })),
      talkingPoints: b.talk ?? [], demoIdeas: b.demo ?? [], memberActivity: b.activity,
      ...(b.quick ? { quickCheck: b.quick } : {}),
      recommendedFormat: b.rec ?? format,
      ...(b.notes ? { presentationNotes: b.notes } : {}),
      assetChecklist: b.assets, ...(b.resources ? { resources: b.resources } : {}),
    },
  };
}

// ---------- Section 1 (shown first): AI Bots & Interactive Practice Tools ----------

const aiBots: Lesson[] = [
  L('AB-01', 'Start Here', 'Meet Your AI Practice Partners: How to Use the VA Academy Bots', 'Video', 'Beginner', 12, {
    objective: 'Members can choose the right VA Academy practice bot for their current step and use it safely with a free AI account.',
    outline: [['Why AI is a practice partner, not a replacement', 2], ['Tour of the bot lineup in hiring order: Niche → Resume/Portfolio → Applications → Interview → Rates → Client messages', 4],
      ['Demo: open a bot, answer its questions, review the output', 4], ['Safety rules: no client data, check every output, make it sound like you', 2]],
    talk: ['AI helps you practice and draft; you own the final work', 'One bot, one job', 'Free ChatGPT, Claude or Gemini accounts are enough', 'Never paste client data or personal ID details'],
    demo: ['Open the Resume Reviewer and ask it to review a sample resume', 'Screen-record opening the Mock Interview Bot and answering one question'],
    activity: 'Pick the bot that matches your current step and write one sentence on how you will use it this week.',
    quick: ['Which bot would you open first if you have not picked a niche yet?', 'Name one thing you should never paste into an AI tool.'],
    rec: 'Short screen-recorded video with captions', assets: ['Bot lineup slide', 'Screen recording', 'Captions', 'Thumbnail'],
  }),
  L('AB-02', 'Start Here', 'Niche Helper Bot', 'Bot Practice', 'Beginner', 15, {
    objective: 'Narrow down to one or two fitting niches using your background and interests.',
    outline: ['What the bot asks: background, what you enjoy, hours you can study', 'Demo session', 'Reading the 3 suggestions with honest pros and cons', 'Picking one and writing a niche statement'],
    talk: ['One clear niche beats five', 'Your past work (BPO, teaching, admin, healthcare) is an asset'],
    demo: ['Run a full session with a sample background and read the suggestions together'],
    activity: 'Run a session and write: "I help [client type] with [role] so they can [outcome]."',
    quick: ['Why is one clear niche better than five?'],
    rec: 'Bot practice with a short demo video', assets: ['Master prompt text', 'Sample conversation screenshot'],
  }),
  L('AB-03', 'Start Here', 'Resume Reviewer Bot', 'Bot Practice', 'Beginner', undefined, {
    objective: 'Improve a VA resume for remote clients.',
    outline: ['Paste your resume (remove phone and address first)', 'The bot flags issues: vague bullets, personal details not needed, ATS problems', 'Rewrite bullets as results', 'Final check'],
    talk: ['Tailor to one role', 'Result = what you did + tool + outcome', 'AI should never invent experience'],
    demo: ['Review a sample resume and rewrite two weak bullets live'],
    activity: 'Apply 3 of the bot’s suggestions and save before and after versions.',
    quick: ['What three parts make a strong resume bullet?'],
    rec: 'Bot practice', assets: ['Sample resume (no real personal data)', 'Prompt', 'Checklist'],
  }),
  L('AB-04', 'Start Here/Get Hired', 'Portfolio Coach Bot', 'Bot Practice', 'Beginner', undefined, {
    objective: 'Plan 3 practice samples that prove your target role.',
    outline: ['Choose your role', 'Brainstorm practice projects', 'Write a case study card: problem, steps, tools, result', 'Organize a Drive folder'],
    talk: ['Practice samples are fine when clearly labeled as samples', 'Show the steps, not just the result'],
    activity: 'Draft 3 case study cards labeled "sample work".',
    rec: 'Bot practice', assets: ['Case study card template', 'Prompt'],
  }),
  L('AB-05', 'Get Hired', 'Application & Cover Letter Coach Bot', 'Bot Practice', 'Beginner', undefined, {
    objective: 'Write tailored applications that mirror the client’s needs.',
    outline: ['Paste the job post', 'Find the top 3 needs and any screening instructions', 'Draft the opener about their problem', 'Add proof and a next step', 'Edit it so it sounds like you'],
    talk: ['Follow every instruction in the post', 'No copy-paste applications'],
    demo: ['Use a sample job post and build an application from it step by step'],
    activity: 'Write one tailored application for a real job post.',
    quick: ['What should the first line of an application be about?'],
    rec: 'Bot practice', assets: ['Sample job post', 'Prompt'],
  }),
  L('AB-06', 'Get Hired', 'Follow-Up Message Bot', 'Bot Practice', 'Beginner', undefined, {
    objective: 'Send polite, short follow-ups at the right time.',
    outline: ['When to follow up', 'Keep it under 90 words and add something new', 'Handling no reply or a rejection gracefully'],
    talk: ['A follow-up adds value; it doesn’t just ask “any update?”', 'Stay gracious even after a rejection'],
    activity: 'Write one follow-up for an application you sent last week.',
    rec: 'Bot practice', assets: ['Prompt', 'Example follow-up'],
  }),
  L('AB-07', 'Get Hired', 'Mock Interview Bot', 'Bot Practice', 'Beginner + Intermediate', undefined, {
    objective: 'Practice interviews out loud and improve your answers.',
    outline: ['Share the role and interview type', 'Answer 8–10 questions one at a time', 'Get feedback and a stronger version after each answer', 'Final report with 3 focus areas'],
    talk: ['The STAR method', 'A 60-second “tell me about yourself”', 'Prepare 3 questions for the client'],
    demo: ['A live mock interview clip with feedback'],
    activity: 'Complete one mock interview and re-record your weakest answer.',
    quick: ['What does STAR stand for?', 'How long should “tell me about yourself” take?'],
    rec: 'Bot practice, practiced out loud', assets: ['Prompt', 'Question list', 'Feedback rubric'],
  }),
  L('AB-08', 'Get Hired/Level Up', 'Rate Confidence Coach Bot (Know and Respect Your Rate)', 'Bot Practice', 'Intermediate', undefined, {
    objective: 'Prepare to state and defend a fair rate professionally, and respond to lowball offers.',
    outline: ['Know your role, skills and scope', 'Practice saying your rate calmly', 'Scripts for “Can you do it cheaper?”', 'When to walk away respectfully'],
    talk: ['Know your worth', 'Compare scope, hours and terms, not just the headline', 'Never undersell yourself out of fear'],
    activity: 'Write and rehearse your rate answer and one lowball response.',
    rec: 'Bot practice with role-play', notes: 'No specific rate figures in member-facing content unless Kern approves.',
    assets: ['Prompt', 'Role-play script'],
  }),
  L('AB-09', 'Thrive', 'Client Message Coach Bot', 'Bot Practice', 'Intermediate', undefined, {
    objective: 'Write clear client updates, EOD reports and difficult messages.',
    outline: ['Describe the situation', 'Choose the tone', 'Get two versions', 'Edit and send'],
    talk: ['Scenarios: a mistake, a delay, scope creep, an after-hours message, an outage', 'Short, clear and calm beats long and apologetic'],
    activity: 'Draft an EOD report and one reply to a difficult message.',
    rec: 'Bot practice', assets: ['Prompt', 'Scenario cards'],
  }),
  L('AB-10', 'Start Here/Level Up', 'Prompt Coach Bot', 'Bot Practice', 'Beginner', undefined, {
    objective: 'Learn to write better prompts.',
    outline: ['Role, context, task, format, rules', 'Improve a weak prompt step by step', 'Save good prompts'],
    talk: ['A clear prompt saves editing time', 'Keep a personal prompt list'],
    activity: 'Improve 3 weak prompts and save them to a personal prompt list.',
    rec: 'Bot practice', assets: ['Prompt', 'Before and after examples'],
  }),
  L('AB-11', 'All stages', 'Using AI Bots Ethically and Safely', 'Video', 'Beginner', undefined, {
    objective: 'Use AI honestly, protect privacy and keep your own voice.',
    outline: ['Never paste passwords, IDs or confidential client data', 'Check facts and numbers', 'Disclose AI use when a client asks', 'Don’t submit AI text unchanged'],
    talk: ['Clients trust you with their information', 'Your own voice is part of your value'],
    activity: 'Write your personal AI use rules (5 lines).',
    quick: ['Name two things you should never paste into an AI tool.'],
    rec: 'Short video', assets: ['Do and don’t slide', 'Recording'],
  }),
];

// ---------- Section 2: Roadmaps & 4-Stage Learning Path ----------

const roadmaps: Lesson[] = [
  L('RM-01', 'Start Here', 'Welcome to VA Academy: Your Roadmap', 'Video', 'Beginner', 8, {
    objective: 'Understand the four stages and where you are.',
    outline: ['What VA Academy is: free, for Filipinos', 'The four stages', 'How to use this plan', 'Join the VA Academy community'],
    talk: ['One clear road: Start Here → Get Hired → Thrive → Level Up', 'Every lesson ends with something you can show'],
    activity: 'Write your “why” and your 90-day goal.',
    quick: ['What are the four stages, in order?'],
    rec: 'Short welcome video', assets: ['Roadmap graphic', 'Recording'],
  }),
  L('RM-02', 'Start Here', 'Stage 1: Start Here', 'Guide', 'Beginner', undefined, {
    objective: 'Set up your foundations: equipment, niche, core tools and resume basics.',
    outline: ['Equipment check', 'What a VA does', 'Pick a niche', 'Set up your workspace', 'Resume draft'],
    activity: 'Complete the Stage 1 checklist.', rec: 'Guide', assets: ['Stage 1 checklist'],
  }),
  L('RM-03', 'Get Hired', 'Stage 2: Get Hired', 'Guide', 'Beginner', undefined, {
    objective: 'Build your application kit and start applying consistently.',
    outline: ['Profiles', 'Portfolio', 'Intro video', 'Applications', 'Interview prep', 'Rate conversation', 'Written agreement'],
    activity: 'Send and log your first applications.', rec: 'Guide', assets: ['Stage 2 checklist', 'Tracker link'],
  }),
  L('RM-04', 'Thrive', 'Stage 3: Thrive', 'Guide', 'Intermediate', undefined, {
    objective: 'Succeed in your first weeks with a client.',
    outline: ['Onboarding', 'Folder structure', 'EOD reports', 'SOPs', 'Communication', 'Time tracking'],
    activity: 'Create your first EOD report and SOP.', rec: 'Guide', assets: ['EOD template', 'SOP template'],
  }),
  L('RM-05', 'Level Up', 'Stage 4: Level Up', 'Guide', 'Intermediate', undefined, {
    objective: 'Specialize, use AI and automation, and grow professionally.',
    outline: ['Niche depth', 'Templates', 'Simple automations', 'Direct outreach', 'Rate review with proof of results'],
    activity: 'Pick one skill to deepen and plan 2 weeks of practice.', rec: 'Guide', assets: ['Level Up checklist'],
  }),
  L('RM-06', 'Start Here', 'Find Your Starting Point (VA Academy Road Finder)', 'Worksheet', 'Beginner', undefined, {
    objective: 'Identify your stage and your next 3 steps.',
    outline: ['Where are you now?', 'What is holding you back?', 'How do you like to learn?', 'Is your setup ready?', 'Do you know your niche?', 'Result: your stage and next steps'],
    activity: 'Complete the worksheet and write your next 3 steps.',
    rec: 'Interactive tool / worksheet', notes: 'Start as a printable worksheet; an interactive version can come later.', assets: ['Worksheet PDF'],
  }),
  L('RM-07', 'Start Here', 'Two Ways to Learn: Self-Paced or 30-Day Plan', 'Guide', 'Beginner', undefined, {
    objective: 'Choose a pace that fits your schedule.',
    outline: ['The self-paced stage path', 'The daily 30-day plan', 'How to switch between them'],
    activity: 'Choose a path and set a weekly study schedule.', rec: 'Guide', assets: ['One-page comparison'],
  }),
];

// ---------- Section 3: 30-Day Launch Plan ----------

const DAYS: [string, string, string, string, string][] = [
  // [day, title, stage, objective, deliverable]
  ['1', 'Orientation + Your Why', 'Start Here', 'Know what a VA does and why you want this', '“My VA Journey” doc'],
  ['2', 'Workspace + Tools Setup', 'Start Here', 'Set up a professional email, Drive folders, Canva, Zoom and Slack', 'Organized Drive'],
  ['3', 'Equipment & Backup Check', 'Start Here', 'Confirm your setup and backup plan', 'Setup checklist'],
  ['4', 'Resume Part 1', 'Start Here', 'Write your contact details, summary and skills', 'Draft sections'],
  ['5', 'Resume Part 2', 'Start Here', 'Add experience and polish', 'Resume PDF'],
  ['6', 'Niche Deep Dive', 'Start Here', 'Understand the daily work and tools of your niche', 'Niche statement'],
  ['7', 'Rest + Week 1 Reflection', 'Start Here', 'Review and rest', 'Reflection'],
  ['8', 'Cover Letter + Email Templates', 'Get Hired', 'Write two tailored templates', '2 templates'],
  ['9', 'Intro Video', 'Get Hired', 'Script and record a 60–90 second intro', 'Video link'],
  ['10', 'Core Tool 1', 'Start Here', 'Learn your niche’s main tool', 'Practice file'],
  ['11', 'Core Tool 2', 'Start Here', 'Learn the second tool', 'Practice file'],
  ['12–13', 'Portfolio Project 1', 'Get Hired', 'Build your first sample', 'Portfolio folder + index'],
  ['14', 'Rest + Week 2 Reflection', 'Get Hired', 'Review your toolkit', 'Reflection'],
  ['15', 'OnlineJobs.ph Profile', 'Get Hired', 'Complete your profile', 'Profile link'],
  ['16', 'Upwork & LinkedIn Profiles', 'Get Hired', 'Make your profiles consistent', 'Profile links'],
  ['17', 'Application Tracker + Research', 'Get Hired', 'Track and research your targets', 'Tracker with 10 targets'],
  ['18', 'First Applications', 'Get Hired', 'Send tailored applications', 'Logged applications'],
  ['19', 'Interview Preparation', 'Get Hired', 'Prepare answers and practice on camera', 'Answer sheet'],
  ['20', 'More Applications + Follow-ups', 'Get Hired', 'Keep applying and follow up', 'Updated tracker'],
  ['21', 'Rest + Mid-Plan Check', 'Get Hired', 'Assess and adjust', 'Assessment'],
  ['22–23', 'Portfolio Project 2 + Profile Updates', 'Get Hired', 'Show your range', '2nd portfolio piece'],
  ['24', 'Applications + Direct Outreach', 'Get Hired', 'Add direct outreach', 'Outreach messages'],
  ['25', 'Client Onboarding Kit', 'Thrive', 'Prepare for your first client', 'Onboarding kit'],
  ['26', 'Getting Paid Safely + Scam Awareness', 'Get Hired', 'Set up payments and learn scam red flags', 'Payment checklist'],
  ['27', 'Rates, Negotiation + Agreements', 'Get Hired', 'Know and state your rate; get terms in writing', 'Rate statement + checklist'],
  ['28', 'Final Applications + Follow-up Sweep', 'Get Hired', 'Follow up on all open applications', 'Updated tracker'],
  ['29', 'Build Your Weekly System', 'Thrive', 'Set a routine for after Day 30', 'Weekly routine'],
  ['30', 'Celebrate + Next Chapter', 'Thrive', 'Review your progress and plan ahead', 'Next-step plan'],
];
const plan30: Lesson[] = DAYS.map(([day, title, stage, objective, deliverable]) => {
  const rest = /^Rest/.test(title);
  const id = `P30-${day.split('–')[0].padStart(2, '0')}`;
  return L(id, stage, `Day ${day} · ${title}`, rest ? 'Worksheet' : 'Video', 'Beginner', rest ? 30 : 150, {
    objective: `${objective}.`,
    outline: rest
      ? [['Look back: what you finished this week', 10], ['Reflection questions', 15], ['Plan next week', 5]]
      : [['Today’s goal', 1], ['Short teaching or demo', 15], ['Guided task (main block)', 120], ['Checklist and reflection', 5]],
    talk: rest ? ['Rest is part of the plan', 'Progress over perfection'] : ['Why today matters', 'The common beginner mistake today', 'One example'],
    activity: `Deliverable: ${deliverable}. Tick off today’s checklist.`,
    rec: rest ? 'Reflection worksheet' : 'Short video + worksheet',
    notes: rest ? undefined : (day === '27' ? 'No specific rate figures in member-facing content unless Kern approves.' : undefined),
    assets: rest ? ['Reflection questions'] : ['Slides', 'Screen recording', 'Template link', 'Captions'],
  });
});

// ---------- Section 4: Niche Quiz & Niche Explorer ----------

const niche: Lesson[] = [
  L('NQ-01', 'Start Here', 'What Is a Niche and Why Choose One', 'Video', 'Beginner', undefined, {
    objective: 'Understand niches and why focus helps your applications.',
    outline: ['Niche vs general VA', 'How clients search', 'Examples of niches', 'Choosing one to start'],
    activity: 'List 3 niches that interest you.', rec: 'Video', assets: ['Slides', 'Recording'],
  }),
  L('NQ-02', 'Start Here', 'VA Academy Niche Self-Assessment', 'Worksheet', 'Beginner', undefined, {
    objective: 'Match your strengths to niches.',
    outline: ['How to answer honestly', 'Work through the statements: organizing, people care, writing, creativity, numbers, tech and AI, selling, leading, detail, speaking on calls',
      'Background, tools, preferred industry and goals', 'Read your strengths', 'Match them to niche families'],
    activity: 'Complete the assessment and note your top strengths.',
    rec: 'Worksheet / interactive tool', assets: ['Assessment form (Google Forms, free)', 'Results guide'],
  }),
  L('NQ-03', 'Start Here', 'Niche Families Overview', 'Guide', 'Beginner', undefined, {
    objective: 'Get to know the main niche families and how beginner-friendly each one is.',
    outline: ['Admin & Operations', 'Marketing & Content', 'Sales & Lead Generation', 'Customer Support', 'E-commerce', 'AI & Automation',
      'Industry Specialists (real estate, healthcare, bookkeeping, legal and others)', 'For each: daily tasks, common tools, beginner-friendliness'],
    activity: 'Mark the families that fit you.', rec: 'Guide', notes: 'No pay figures.', assets: ['Niche map graphic'],
  }),
  L('NQ-04', 'Start Here', 'Compare Niches and Choose One', 'Worksheet', 'Beginner', undefined, {
    objective: 'Compare up to 3 niches by tasks, tools, interest and learning time.',
    outline: ['Pick 3 niches', 'Fill in the comparison rows', 'Check job posts for each', 'Choose one'],
    activity: 'Fill in the comparison sheet and choose one main niche.', rec: 'Worksheet', assets: ['Comparison worksheet'],
  }),
  L('NQ-05', 'Start Here/Level Up', 'Your Niche Learning Path', 'Guide', 'Beginner + Intermediate', undefined, {
    objective: 'Follow a path: foundations → core tools → practice → portfolio sample → applying.',
    outline: ['Foundations', 'Core tools', 'Practice', 'Portfolio sample', 'Applying', 'A practice task for each step'],
    activity: 'Write your niche path with weekly milestones.', rec: 'Guide', assets: ['Path template'],
  }),
  L('NQ-06', 'Start Here', '7-Day Niche Validation Sprint', 'Worksheet', 'Beginner', undefined, {
    objective: 'Test a niche with real job posts and a practice task.',
    outline: ['Days 1–2: read job posts', 'Days 3–5: practice task', 'Day 6: review', 'Day 7: write your pitch'],
    activity: 'Save 5 job posts, do one practice task and write your pitch.', rec: 'Worksheet', assets: ['Sprint tracker'],
  }),
];

// ---------- Section 5: Learning Hub ----------

const track = (id: string, stage: string, role: string, audience: Audience, lessons: string[], tools: string[], practice: string, sample: string) =>
  L(id, stage, `Skill Track: ${role}`, 'Video series', audience, undefined, {
    objective: `Handle the core tasks of a ${role} VA.`,
    outline: lessons,
    talk: [`Core tools: ${tools.join(', ')}`],
    activity: `Practice task: ${practice}. Portfolio sample: ${sample}.`,
    rec: 'Video series (3–5 short lessons)', assets: ['Slides', 'Demo recordings', 'Practice files'],
  });

const learningHub: Lesson[] = [
  L('LH-01', 'Start Here', 'What a VA Actually Does', 'Video', 'Beginner', undefined, {
    objective: 'Understand what VAs do day to day.',
    outline: ['VA roles', 'Daily tasks', 'Tools', 'Remote work expectations', 'How AI is changing the work'],
    activity: 'List 5 tasks you could do for a client.', rec: 'Video', assets: ['Slides', 'Recording'],
  }),
  L('LH-02', 'Start Here', 'Professional Communication in English', 'Video + Worksheet', 'Beginner', undefined, {
    objective: 'Write clear, professional messages.',
    outline: ['Clear emails', 'Tone', 'Subject lines', 'Confirming understanding'],
    activity: 'Rewrite 3 unclear emails.', rec: 'Video + worksheet', assets: ['Email examples worksheet'],
  }),
  L('LH-03', 'Start Here', 'Time Zones and Scheduling', 'Guide', 'Beginner', undefined, {
    objective: 'Work confidently across client time zones.',
    outline: ['Client time zones', 'Overlap hours', 'Daylight saving time'],
    activity: 'Convert 5 meeting times.', rec: 'Guide', assets: ['Time zone chart'],
  }),
  L('LH-04', 'Start Here', 'Organization and Task Management Basics', 'Video', 'Beginner', undefined, {
    objective: 'Plan and track your work.',
    outline: ['Task lists', 'Priorities', 'Deadlines', 'Updates'],
    activity: 'Plan a sample workday.', rec: 'Video', assets: ['Task list template'],
  }),
  L('LH-05', 'Thrive', 'Remote Work Professionalism', 'Guide', 'Beginner', undefined, {
    objective: 'Work in a way clients can rely on.',
    outline: ['Reliability', 'Responsiveness', 'Confidentiality', 'Meeting deadlines'],
    activity: 'Write your personal work standards.', rec: 'Guide', assets: ['Checklist'],
  }),
  L('LH-06', 'Start Here/Level Up', 'Curated Free Courses and Certificates', 'Guide', 'Beginner + Intermediate', undefined, {
    objective: 'Choose free courses that strengthen your niche and list certificates honestly.',
    outline: ['How to choose free courses (for example Google, HubSpot, Alison, Coursera audit, Anthropic Academy)', 'Adding certificates honestly to a resume'],
    activity: 'Pick and start one free course for your niche.', rec: 'Guide',
    notes: 'Carol to verify each link is free before publishing.', assets: ['Curated list'],
  }),
  track('LH-07', 'Start Here', 'Admin & Executive Assistance', 'Beginner',
    ['Inbox management', 'Calendar management', 'Travel and research', 'Documents and filing'], ['Gmail', 'Google Calendar', 'Google Docs', 'Google Sheets'],
    'organize a sample inbox and schedule a week of meetings', 'an inbox and calendar setup walkthrough'),
  track('LH-08', 'Start Here', 'Customer Support', 'Beginner',
    ['Tickets and tone', 'Saved replies (macros)', 'Escalation', 'Measuring response times'], ['Zendesk or Freshdesk', 'Gmail', 'Slack'],
    'answer 5 sample tickets', 'a saved-replies kit for a sample shop'),
  track('LH-09', 'Get Hired', 'Social Media & Content', 'Beginner + Intermediate',
    ['Content calendar', 'Graphics in Canva', 'Captions', 'Scheduling and community replies'], ['Canva', 'Meta Business Suite', 'Later'],
    'plan and design one week of posts', 'a one-week content calendar with graphics'),
  track('LH-10', 'Get Hired', 'Sales & Lead Generation / Appointment Setting', 'Intermediate',
    ['Who the ideal customer is', 'Building a prospect list', 'Outreach messages', 'Booking appointments and CRM notes'], ['Apollo', 'LinkedIn', 'HubSpot', 'Calendly'],
    'build a list of 20 sample prospects', 'a prospect list with outreach messages'),
  track('LH-11', 'Get Hired', 'E-commerce Support', 'Intermediate',
    ['Product listings', 'Order support', 'Inventory sheet', 'Returns'], ['Shopify', 'Google Sheets', 'Gmail'],
    'write 3 product listings and an inventory sheet', 'a sample store support pack'),
  L('LH-12', 'All stages', 'Quick Checks and Practice Quizzes', 'Interactive Tool', 'Beginner', undefined, {
    objective: 'Check understanding after each module with 3–5 questions.',
    outline: ['Question types', 'Feedback for wrong answers', 'Retry'],
    activity: 'Take the quick check after each module.', rec: 'Interactive tool', assets: ['Quiz bank (Google Forms)'],
  }),
];

// ---------- Section 6: Career Kit ----------

const careerKit: Lesson[] = [
  L('CK-01', 'Start Here', 'How the VA Industry Works', 'Video', 'Beginner', undefined, {
    objective: 'Understand the ways VAs work and where clients look.',
    outline: ['Direct clients, agencies, marketplaces, remote employment', 'Where clients look', 'Glossary: EOD, SOP, trial task, scope, NDA'],
    activity: 'Read 5 real job posts and note the repeated requirements.', rec: 'Video', assets: ['Glossary sheet'],
  }),
  L('CK-02', 'Start Here', 'Are You Ready? Skills and Readiness Check', 'Worksheet', 'Beginner', undefined, {
    objective: 'See where you stand and what to work on.',
    outline: ['Rate yourself Not yet / Partly / Yes on communication, tools, setup, role skills, proof and professionalism', 'Find your top 3 gaps', 'Plan to close them'],
    activity: 'List your top 3 gaps and a plan to close them.', rec: 'Worksheet', assets: ['Readiness worksheet'],
  }),
  L('CK-03', 'Start Here', 'Build a Resume That Gets Read', 'Video + Template', 'Beginner', undefined, {
    objective: 'Build a resume tailored to one VA role.',
    outline: ['Structure', 'Results bullets', 'Remove personal details that aren’t needed', 'Tailor to the role'],
    activity: 'A finished, tailored resume.', rec: 'Video + template', assets: ['Resume template', 'Before and after example'],
  }),
  L('CK-04', 'Get Hired', 'Profiles That Get Found', 'Video', 'Beginner', undefined, {
    objective: 'Set up profiles clients can find and trust.',
    outline: ['OnlineJobs.ph', 'Upwork', 'LinkedIn headlines and summaries', 'Consistency across profiles'],
    activity: 'Update one profile.', rec: 'Video', assets: ['Headline examples'],
  }),
  L('CK-05', 'Get Hired', 'Portfolio Without Experience', 'Guide + Template', 'Beginner', undefined, {
    objective: 'Show proof of your skills before your first client.',
    outline: ['Practice samples labeled as samples', 'Case study format', 'A Drive folder clients can open'],
    activity: 'Create 3 sample projects.', rec: 'Guide + template', assets: ['Portfolio template'],
  }),
  L('CK-06', 'Get Hired', 'Intro Video', 'Video', 'Beginner', undefined, {
    objective: 'Record a short, confident intro video.',
    outline: ['Script beats: who you help, what you do, proof, how you work, close', 'Lighting', 'Recording checklist'],
    activity: 'Record your intro video.', rec: 'Video', assets: ['Script template', 'Sample video'],
  }),
  L('CK-07', 'Get Hired', 'Applications and Cover Letters That Get Replies', 'Video + Worksheet', 'Beginner', undefined, {
    objective: 'Write applications that answer what the client needs.',
    outline: ['Mirror the client’s problem', 'Proof', 'Next step', 'Follow the instructions'],
    activity: 'Write one tailored application.', rec: 'Video + worksheet', assets: ['Cover letter template'],
  }),
  L('CK-08', 'Get Hired', 'Where to Find Clients Safely', 'Guide', 'Beginner', undefined, {
    objective: 'Find legitimate places to apply.',
    outline: ['Job boards', 'Agencies', 'LinkedIn', 'Communities', 'Vet each one'],
    activity: 'Shortlist 10 places to apply.', rec: 'Guide', notes: 'Don’t endorse unverified listings.', assets: ['Shortlist sheet'],
  }),
  L('CK-09', 'Get Hired', 'Application Tracker and Follow-Ups', 'Template', 'Beginner', undefined, {
    objective: 'Keep every application and follow-up in one place.',
    outline: ['Log company, role, date, status and follow-up date'],
    activity: 'Log your applications.', rec: 'Template walkthrough', assets: ['Tracker template'],
  }),
  L('CK-10', 'Get Hired', 'Interview Preparation and STAR Answers', 'Video + Worksheet', 'Beginner', undefined, {
    objective: 'Walk into interviews prepared.',
    outline: ['Common questions', 'The STAR method', 'Questions to ask', 'Pre-call checklist'],
    activity: 'Write 3 STAR stories.', rec: 'Video + worksheet', assets: ['Question bank', 'STAR worksheet'],
  }),
  L('CK-11', 'Get Hired', 'Trial Tasks: What’s Fair', 'Guide', 'Beginner', undefined, {
    objective: 'Know which trial tasks are fair and how to ask about them.',
    outline: ['Short tests are common', 'Long unpaid real work is a red flag', 'Ask whether it’s paid'],
    activity: 'Write a polite reply asking about a trial task.', rec: 'Guide', assets: ['Script examples'],
  }),
  L('CK-12', 'Get Hired', 'Spot Job Scams', 'Video', 'Beginner', undefined, {
    objective: 'Recognize and avoid job scams.',
    outline: ['Never pay to get hired', 'Protect OTPs and bank details', 'Be wary of moves to Telegram or WhatsApp', 'Check the company'],
    activity: 'Review 3 sample posts and flag the red flags.',
    quick: ['A “client” asks for a fee before you start. What do you do?'],
    rec: 'Video', assets: ['Red-flag checklist'],
  }),
  L('CK-13', 'Get Hired', 'Know and Respect Your Rate', 'Video + Worksheet', 'Beginner + Intermediate', undefined, {
    objective: 'Understand your value, scope and terms, and respond to lowball offers professionally.',
    outline: ['Define scope and hours', 'Know your minimum acceptable terms', 'State your rate calmly', 'Reply to lowball offers', 'When to decline respectfully'],
    talk: ['Lowball offers undervalue skilled Filipino VAs', 'Professionalism includes knowing your worth', 'No income promises'],
    activity: 'Write your rate statement and a polite lowball reply.', rec: 'Video + worksheet',
    notes: 'Any specific figures only if Kern approves, for private use.', assets: ['Worksheet', 'Role-play script'],
  }),
  L('CK-14', 'Get Hired', 'Offers, Agreements and Contracts', 'Guide + Template', 'Beginner', undefined, {
    objective: 'Get the terms of an offer clear and in writing.',
    outline: ['Confirm hours, payment schedule, scope and notice', 'Get it in writing'],
    activity: 'Review a sample offer with the checklist.', rec: 'Guide + template', assets: ['Agreement template'],
  }),
  L('CK-15', 'Thrive', 'Getting Paid Safely', 'Guide', 'Beginner', undefined, {
    objective: 'Set up safe ways to receive payment.',
    outline: ['Common payment platforms', 'Verification', 'Invoices', 'Never send money back to “release” a payment'],
    activity: 'Work through the payment account setup checklist.', rec: 'Guide', assets: ['Checklist'],
  }),
];

// ---------- Section 7: AI Ready Lab ----------

const aiLab: Lesson[] = [
  L('AI-01', 'Start Here', 'AI Basics for VAs', 'Video', 'Beginner', undefined, {
    objective: 'Understand how AI writes and why it makes mistakes.',
    outline: ['How AI writes', 'Why it makes mistakes', 'Where to check it'],
    activity: 'Ask AI a question and fact-check the answer.', rec: 'Video', assets: ['Slides', 'Recording'],
  }),
  L('AI-02', 'Start Here', 'Your AI Readiness Check', 'Worksheet', 'Beginner', undefined, {
    objective: 'Find your starting point with AI.',
    outline: ['Short self-check: AI use, prompting, checking output, data rules'],
    activity: 'Complete the check and pick your starting lesson.', rec: 'Worksheet', assets: ['Worksheet'],
  }),
  L('AI-03', 'Start Here', 'Writing Good Prompts', 'Video + Worksheet', 'Beginner', undefined, {
    objective: 'Write clear prompts for VA tasks.',
    outline: ['Role, context, task, format, rules', 'Examples'],
    activity: 'Write 3 prompts for VA tasks.', rec: 'Video + worksheet', assets: ['Prompt worksheet'],
  }),
  L('AI-04', 'Start Here', 'Improving Weak AI Output', 'Video', 'Beginner', undefined, {
    objective: 'Turn a weak AI draft into a good one.',
    outline: ['Give precise feedback', 'Add examples', 'Iterate'],
    activity: 'Improve one weak AI draft in 3 rounds.', rec: 'Video', assets: ['Before and after examples'],
  }),
  L('AI-05', 'Thrive', 'AI for Everyday VA Tasks', 'Video', 'Beginner + Intermediate', undefined, {
    objective: 'Use AI for common VA work.',
    outline: ['Drafting emails', 'Summarizing meetings', 'Creating SOPs', 'Research'],
    activity: 'Create an SOP draft with AI and edit it.', rec: 'Video', assets: ['Demo recording'],
  }),
  L('AI-06', 'Level Up', 'Choosing the Right AI Tool', 'Guide', 'Intermediate', undefined, {
    objective: 'Pick the right AI tool for the task.',
    outline: ['ChatGPT, Claude, Gemini and NotebookLM', 'When to use each'],
    activity: 'Match 5 tasks to tools.', rec: 'Guide', assets: ['Comparison chart'],
  }),
  L('AI-07', 'Level Up', 'Simple Automations', 'Video', 'Intermediate', undefined, {
    objective: 'Understand how simple automations work.',
    outline: ['Trigger → steps → output', 'Intro to Zapier and Make', 'Keep a human check'],
    activity: 'Map one automation on paper.', rec: 'Video', assets: ['Workflow diagram'],
  }),
  L('AI-08', 'All stages', 'AI Ethics and Client Confidentiality', 'Video', 'Beginner', undefined, {
    objective: 'Use AI in ways clients can trust.',
    outline: ['What never to paste', 'Ask clients which tools are allowed', 'Be transparent', 'Verify output'],
    activity: 'Draft a message asking a client about AI tool approval.',
    quick: ['Who decides which AI tools you may use for a client’s work?'],
    rec: 'Video', assets: ['Do and don’t slide'],
  }),
  L('AI-09', 'Level Up', 'AI Portfolio Projects', 'Worksheet', 'Intermediate', undefined, {
    objective: 'Build portfolio proof of AI skills.',
    outline: ['Inbox triage system', 'Meeting notes to action items', 'SOP library', 'Spreadsheet cleanup (sample data only)'],
    activity: 'Complete one project and add it to your portfolio.', rec: 'Worksheet', assets: ['Project briefs'],
  }),
];

// ---------- Section 8: Templates & Guides (standard walkthrough brief) ----------

const tg = (id: string, stage: string, title: string, format: string, activity: string, audience: Audience = 'Beginner', notes?: string) =>
  L(id, stage, title, format, audience, undefined, {
    objective: 'Use the template correctly with a client.',
    outline: ['What it’s for', 'Walkthrough', 'Customize it', 'Share it'],
    demo: ['Fill in a sample copy'], activity, rec: format === 'Guide' ? 'Guide walkthrough' : 'Template walkthrough (screen recording)', notes,
    assets: ['Template link', 'Screen recording', 'Captions'],
  });
const templates: Lesson[] = [
  tg('TG-01', 'Thrive', 'End-of-Day Report Template', 'Template', 'Write one EOD: done, in progress, blockers, tomorrow.'),
  tg('TG-02', 'Thrive', 'SOP Template', 'Template', 'Document one recurring task.'),
  tg('TG-03', 'Thrive', 'Inbox and Calendar Tracker', 'Template', 'Set up a sample tracker.'),
  tg('TG-04', 'Thrive', 'Client Onboarding Checklist and Welcome Packet', 'Template', 'Prepare your onboarding kit.'),
  tg('TG-05', 'Thrive', 'Client Preference Sheet', 'Template', 'Fill in a sample preference sheet.'),
  tg('TG-06', 'Thrive', 'Weekly Progress Report', 'Template', 'Write a weekly report.'),
  tg('TG-07', 'Thrive', 'Time Tracker / Time Sheet', 'Template', 'Log a sample week.'),
  tg('TG-08', 'Thrive', 'Invoice Template and Payment Log', 'Template', 'Walk through the template with a blank sample.', 'Beginner', 'Template only; no figures shown on this page.'),
  tg('TG-09', 'Get Hired', 'Job Application Tracker', 'Template', 'Log your applications.'),
  tg('TG-10', 'Level Up', 'Lead Prospecting and Outreach Tracker', 'Template', 'List 10 prospects.'),
  tg('TG-11', 'Thrive', 'Folder Structure Guide', 'Guide', 'Build your Drive structure.'),
  tg('TG-12', 'Get Hired', 'Agreements Pack: Independent Contractor Agreement, Statement of Work, Mutual NDA', 'Template', 'Review each document and note the key terms.'),
  tg('TG-13', 'Level Up', 'Simple Automation Scripts (Codes for Efficiency)', 'Guide', 'Try one script on sample files: file sorting or calendar conflict checks.', 'Intermediate', 'Optional advanced lesson.'),
];

// ---------- Section 9: Tool Tutorials (standard brief) ----------

const tt = (id: string, stage: string, title: string, audience: Audience = 'Beginner') =>
  L(id, stage, title, 'Video', audience, undefined, {
    objective: 'Use the tool confidently for client work.',
    outline: ['What it’s for', 'Core features demo', 'Hands-on task', 'Common mistakes'],
    activity: 'Do the practice task in a free account.', rec: 'Screen-recorded video',
    assets: ['Screen recording', 'Practice file', 'Captions'],
  });
const tools: Lesson[] = [
  tt('TT-01', 'Start Here', 'Gmail: Labels, Filters, Templates'),
  tt('TT-02', 'Start Here', 'Google Calendar: Scheduling Across Time Zones'),
  tt('TT-03', 'Start Here', 'Google Drive: Folders, Sharing, Permissions'),
  tt('TT-04', 'Start Here', 'Google Docs: SOPs, Comments, Suggestions'),
  tt('TT-05', 'Start Here', 'Google Sheets: Trackers, Formulas, Formatting'),
  tt('TT-06', 'Thrive', 'Slack and Microsoft Teams'),
  tt('TT-07', 'Start Here', 'Zoom and Google Meet'),
  tt('TT-08', 'Thrive', 'Loom: Screen Recordings for Updates'),
  tt('TT-09', 'Thrive', 'Notion: Wikis, SOPs, Boards'),
  tt('TT-10', 'Thrive', 'Trello, Asana, ClickUp Basics'),
  tt('TT-11', 'Start Here', 'Canva: Graphics and Simple Portfolios'),
  tt('TT-12', 'Level Up', 'CRM Basics (HubSpot, GoHighLevel overview)', 'Intermediate'),
  tt('TT-13', 'Start Here', 'Password Managers and Account Security'),
  tt('TT-14', 'Thrive', 'Calendly and Scheduling Links'),
];

// ---------- Section 10: Equipment & Home-Office Readiness ----------

const equipment: Lesson[] = [
  L('EQ-01', 'Start Here', 'Setup Fit Check', 'Worksheet', 'Beginner', undefined, {
    objective: 'Check that your setup is ready for client work.',
    outline: ['Device', 'Processor', 'RAM', 'Storage', 'OS', 'Internet', 'Backup'],
    activity: 'Complete the fit check and list your fixes.', rec: 'Worksheet', assets: ['Checklist'],
  }),
  L('EQ-02', 'Start Here', 'Laptop or Desktop Basics', 'Guide', 'Beginner', undefined, {
    objective: 'Know what a work computer needs.',
    outline: ['Minimum vs recommended specs', 'Refurbished options', 'How to find your specs'],
    activity: 'Find your computer’s specs and compare them with the chart.', rec: 'Guide',
    notes: 'Avoid specific prices unless Kern wants them.', assets: ['Specs chart'],
  }),
  L('EQ-03', 'Start Here', 'Internet Speed and Backup Connection', 'Guide', 'Beginner', undefined, {
    objective: 'Keep working when your internet drops.',
    outline: ['Speed test', 'Wired connection', 'Backup data SIM or pocket Wi-Fi'],
    activity: 'Run and save a speed test.', rec: 'Guide', assets: ['Guide'],
  }),
  L('EQ-04', 'Start Here', 'Power Backup for Brownouts', 'Guide', 'Beginner', undefined, {
    objective: 'Have a plan for brownouts.',
    outline: ['AVR, UPS, power bank', 'Backup location', 'Brownout message to your client'],
    activity: 'Write your brownout plan.', rec: 'Guide', assets: ['Plan template'],
  }),
  L('EQ-05', 'Start Here', 'Headset, Camera and Lighting', 'Video', 'Beginner', undefined, {
    objective: 'Look and sound clear on calls.',
    outline: ['Clear audio', 'Camera at eye level', 'Light in front of you'],
    activity: 'Record a 30-second test clip.', rec: 'Video', assets: ['Demo'],
  }),
  L('EQ-06', 'Start Here', 'Workspace Setup and Ergonomics', 'Guide', 'Beginner', undefined, {
    objective: 'Set up a workspace that works for long days.',
    outline: ['Quiet space', 'Clean background', 'Posture', 'Telling your household your work hours'],
    activity: 'Set up your workspace and take a photo of your background.', rec: 'Guide', assets: ['Checklist'],
  }),
  L('EQ-07', 'Get Hired', 'Before Your First Shift Checklist', 'Worksheet', 'Beginner', undefined, {
    objective: 'Be ready before your first shift.',
    outline: ['Updates and antivirus', 'Two-step verification', 'Password manager', 'Test call', 'Clean background', 'Backups', 'Household informed of work hours'],
    activity: 'Tick every item.', rec: 'Worksheet', assets: ['Checklist'],
  }),
  L('EQ-08', 'Start Here', 'Buying Safely', 'Guide', 'Beginner', undefined, {
    objective: 'Buy equipment without getting scammed.',
    outline: ['Official stores', 'Warranties', 'Fake listings', 'Ask about an equipment allowance'],
    activity: 'Check one listing against the safe-buying checklist.', rec: 'Guide', assets: ['Safe-buying checklist'],
  }),
];

// Lessons that belong together, shown as "Related lessons" in the drawer (both ways).
const RELATED: [string, string][] = [
  ['AB-02', 'NQ-02'], ['AB-03', 'CK-03'], ['AB-04', 'CK-05'], ['AB-05', 'CK-07'], ['AB-06', 'CK-09'], ['AB-07', 'CK-10'], ['AB-08', 'CK-13'],
  ['AB-09', 'TG-01'], ['AB-10', 'AI-03'], ['AB-11', 'AI-08'], ['RM-06', 'CK-02'], ['RM-07', 'P30-01'], ['NQ-06', 'P30-06'], ['CK-12', 'P30-26'],
  ['CK-13', 'P30-27'], ['CK-06', 'P30-09'], ['CK-09', 'TG-09'], ['EQ-01', 'P30-03'], ['AI-09', 'CK-05'], ['TG-02', 'AI-05'], ['TG-12', 'CK-14'],
];

export const LESSONS: Lesson[] = (() => {
  const all = [...aiBots, ...roadmaps, ...plan30, ...niche, ...learningHub, ...careerKit, ...aiLab, ...templates, ...tools, ...equipment];
  const byId = new Map(all.map((l) => [l.id, l]));
  for (const [a, b] of RELATED) {
    for (const [x, y] of [[a, b], [b, a]]) {
      const l = byId.get(x); if (!l || !byId.has(y)) continue;
      l.brief.relatedLessons = [...new Set([...(l.brief.relatedLessons ?? []), y])];
    }
  }
  return all;
})();
