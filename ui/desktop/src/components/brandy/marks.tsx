import {
  CircleQuestionMark,
  CircleUserRound,
  Gauge,
  Lock,
  AppWindow,
  ArrowUp,
  ArrowUpDown,
  AudioLines,
  Bell,
  Blocks,
  BookOpen,
  BotMessageSquare,
  Brain,
  CalendarDays,
  ChartColumn,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  CodeXml,
  Copy,
  CornerUpLeft,
  Cpu,
  createLucideIcon,
  Download,
  Ellipsis,
  Eye,
  FileText,
  Flag,
  Folder,
  GalleryVerticalEnd,
  Globe,
  Grid2x2,
  GripVertical,
  HardDrive,
  Heart,
  History,
  House,
  Image as ImageIcon,
  Info,
  Keyboard,
  KeyRound,
  LayoutGrid,
  Link as LinkIcon,
  List,
  ListFilter,
  Mail,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorSmartphone,
  Moon,
  Palette,
  PanelLeft,
  PanelRight,
  Paperclip,
  Pause,
  Pencil,
  Pin,
  Play,
  Plug,
  Plus,
  Presentation,
  Rocket,
  RotateCw,
  Scan,
  Search,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  Square,
  SquareArrowOutUpRight,
  SquareTerminal,
  Sun,
  Trash2,
  Users,
  Volume2,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';

export const SPARK =
  'M12 1.5Q13.8 10.2 22.5 12Q13.8 13.8 12 22.5Q10.2 13.8 1.5 12Q10.2 10.2 12 1.5Z';

export type Tone = 'a' | 'b' | 'c';
interface Mark {
  tone: Tone;
  shape: ReactNode;
}

const ring = { fill: 'none', stroke: 'currentColor' } as const;

/** One bold mark per agent, drawn on a 24 grid. The empty name is Brandy, the manager. */
const MARKS: Record<string, Mark> = {
  '': { tone: 'a', shape: <path d={SPARK} /> },
  Buddy: {
    tone: 'a',
    shape: (
      <>
        <path
          d="M4 10.5a8 7.5 0 1 1 5.2 7L4.8 19.6l1-4A7.4 7.4 0 0 1 4 10.5z"
          {...ring}
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        <circle cx="9.2" cy="10.2" r="1.5" />
        <circle cx="14.8" cy="10.2" r="1.5" />
      </>
    ),
  },
  'SEO Specialist': {
    tone: 'b',
    shape: (
      <>
        <circle cx="10.4" cy="10.4" r="5.4" {...ring} strokeWidth="3.2" />
        <path d="M15 15l5 5" {...ring} strokeWidth="3.6" strokeLinecap="round" />
      </>
    ),
  },
  'AI Search Specialist': {
    tone: 'c',
    shape: (
      <path
        fillRule="evenodd"
        d="M4 3h16a2 2 0 012 2v11a2 2 0 01-2 2h-6l-5 4v-4H4a2 2 0 01-2-2V5a2 2 0 012-2zm8 2.2q-.9 4.4-5.3 5.3 4.4.9 5.3 5.3.9-4.4 5.3-5.3-4.4-.9-5.3-5.3z"
      />
    ),
  },
  'Content Writer': {
    tone: 'a',
    shape: <path d="M3.5 20.5l1.7-7L15 3.7a2 2 0 012.8 0l2.5 2.5a2 2 0 010 2.8l-9.8 9.8z" />,
  },
  'Social and Engagement': {
    tone: 'c',
    shape: (
      <>
        <circle cx="8.6" cy="9.2" r="6.1" />
        <circle cx="15.6" cy="15" r="6.1" {...ring} strokeWidth="2.4" />
      </>
    ),
  },
  'Outreach Rep': {
    tone: 'b',
    shape: <path d="M2.4 11.3L21.6 2.6l-7.2 19-3.6-7.6z" />,
  },
  'PR Agent': {
    tone: 'a',
    shape: (
      <path d="M3 18v-6.5a6.5 6.5 0 016.5-6.5v3.2A3 3 0 007 11.2h3V18zM14 18v-6.5a6.5 6.5 0 016.5-6.5v3.2a3 3 0 00-2.5 3h3V18z" />
    ),
  },
  'Review Manager': {
    tone: 'c',
    shape: (
      <path d="M12 1.8l3.1 6.5 7.1.9-5.2 4.9 1.3 7.1L12 17.8l-6.3 3.4L7 14.1 1.8 9.2l7.1-.9z" />
    ),
  },
  'Ads Manager': {
    tone: 'b',
    shape: (
      <>
        <path d="M3 9.5A1.5 1.5 0 014.5 8H8l8.5-5v18L8 16H4.5A1.5 1.5 0 013 14.5z" />
        <path d="M19.5 9v6" {...ring} strokeWidth="2.8" strokeLinecap="round" />
      </>
    ),
  },
  'Email Marketer': {
    tone: 'a',
    shape: <path d="M2.5 5h19L12 12.6zM2.5 8v11h19V8L12 15.6z" />,
  },
  'Market Researcher': {
    tone: 'c',
    shape: (
      <path
        fillRule="evenodd"
        d="M1.5 12C4.6 6.5 8.3 4.5 12 4.5s7.4 2 10.5 7.5c-3.1 5.5-6.8 7.5-10.5 7.5S4.6 17.5 1.5 12zM12 8a4 4 0 100 8 4 4 0 000-8z"
      />
    ),
  },
};

/** Shapes for agents the user makes. The name always lands on the same one. */
const SPARE = [
  'M12 3l9 9-9 9-9-9z',
  'M4 4h7v7H4zM13 13h7v7h-7zM13 4h7v7a7 7 0 01-7-7z',
  'M12 3a9 9 0 019 9h-9zM12 21a9 9 0 01-9-9h9z',
  'M4 20V9h4v11zM10 20V4h4v16zM16 20v-7h4v7z',
  'M12 3l9.5 17h-19z',
  'M3 8l9-5 9 5-9 5zM3 13l9 5 9-5v3l-9 5-9-5z',
  'M12 3a9 9 0 100 18 9 9 0 000-18zm0 5.5a3.5 3.5 0 110 7 3.5 3.5 0 010-7z',
  'M4 5h16v4H4zM4 11h10v4H4zM4 17h6v3H4z',
];
const TONES: Tone[] = ['a', 'b', 'c'];

export function markOf(agent: string): Mark {
  const known = MARKS[agent];
  if (known) return known;
  let hash = 0;
  for (const char of agent) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const shape = <path fillRule="evenodd" d={SPARE[(hash >>> 3) % SPARE.length]} />;
  return { tone: TONES[hash % 3], shape };
}

/** A window with rows in it: the threads of a place. */
const ThreadList = createLucideIcon('thread-list', [
  ['rect', { width: '18', height: '16', x: '3', y: '4', rx: '3', key: 'frame' }],
  ['path', { d: 'M7.5 9.5h.01M11.5 9.5h5M7.5 14.5h.01M11.5 14.5h5', key: 'rows' }],
]);

/** The one set of line icons of the app. */
export const ICONS = {
  home: House,
  workflows: Workflow,
  automations: Clock,
  agents: Users,
  tools: Blocks,
  settings: Settings2,
  plus: Plus,
  search: Search,
  panel: PanelLeft,
  up: ArrowUp,
  down: ChevronDown,
  right: ChevronRight,
  back: ChevronLeft,
  clip: Paperclip,
  check: Check,
  shield: ShieldCheck,
  play: Play,
  folder: Folder,
  file: FileText,
  copy: Copy,
  x: X,
  chip: Cpu,
  keyboard: Keyboard,
  drive: HardDrive,
  bin: Trash2,
  grip: GripVertical,
  edit: Pencil,
  link: LinkIcon,
  key: KeyRound,
  book: BookOpen,
  help: CircleQuestionMark,
  bell: Bell,
  globe: Globe,
  more: Ellipsis,
  history: History,
  download: Download,
  refresh: RotateCw,
  out: SquareArrowOutUpRight,
  pause: Pause,
  talk: AudioLines,
  mute: MicOff,
  screen: Scan,
  monitor: Monitor,
  devices: MonitorSmartphone,
  slides: Presentation,
  speak: Volume2,
  mic: Mic,
  stop: Square,
  brand: Flag,
  memory: Brain,
  buddy: BotMessageSquare,
  side: PanelRight,
  expand: Maximize2,
  shrink: Minimize2,
  filter: ListFilter,
  pin: Pin,
  info: Info,
  reply: CornerUpLeft,
  chat: MessageSquare,
  threads: ThreadList,
  view: AppWindow,
  eye: Eye,
  image: ImageIcon,
  projects: GalleryVerticalEnd,
  library: LayoutGrid,
  sort: ArrowUpDown,
  grid: Grid2x2,
  list: List,
  rocket: Rocket,
  calendar: CalendarDays,
  mail: Mail,
  chart: ChartColumn,
  cart: ShoppingCart,
  heart: Heart,
  sun: Sun,
  moon: Moon,
  cloud: Cloud,
  terminal: SquareTerminal,
  code: CodeXml,
  palette: Palette,
  plug: Plug,
  lock: Lock,
  account: CircleUserRound,
  usage: Gauge,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;
