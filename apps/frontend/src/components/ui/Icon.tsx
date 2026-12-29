import type { SVGProps } from "react";

export type IconName =
  | "personnel"
  | "contracts"
  | "benefits"
  | "attendance"
  | "users"
  | "arrow-right"
  | "close"
  | "search"
  | "download"
  | "plus"
  | "minus"
  | "chevron-left"
  | "chevron-right"
  | "upload"
  | "spinner"
  | "file-pdf"
  | "sort"
  | "edit"
  | "trash"
  | "database"
  | "assets"
  | "check"
  | "copy"
  | "key"
  | "documents"
  | "training"
  | "question"
  | "exam"
  | "chart"
  | "star"
  | "folder"
  | "refresh"
  | "shield"
  | "lock"
  | "unlock"
  | "eye"
  | "link"
  | "history"
  | "maximize"
  | "minimize"
  | "lightbulb"
  | "calendar"
  | "alert"
  | "more"
  | "filter"
  | "image"
  | "activity"
  | "server"
  | "trophy"
  | "home"
  | "logout";

const paths: Record<IconName, JSX.Element> = {
  personnel: (
    <>
      <circle cx="9" cy="7" r="3.25" />
      <path d="M3.5 19c0-3.04 2.46-5.5 5.5-5.5s5.5 2.46 5.5 5.5" />
      <circle cx="17" cy="8" r="2.5" />
      <path d="M15.7 13.6c2.4.4 4.3 2.35 4.3 5.4" />
    </>
  ),
  contracts: (
    <>
      <path d="M6 3.5h8.5L19 8v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" />
      <path d="M14.5 3.5V8H19" />
      <path d="M8.25 12.5h7.5M8.25 15.5h7.5M8.25 9.5h3" />
    </>
  ),
  home: (
    <>
      <path d="M4 11.2 12 4.5l8 6.7V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-7.8Z" />
      <path d="M9.75 20v-5.5h4.5V20" />
    </>
  ),
  benefits: (
    <>
      <rect x="3.5" y="9" width="17" height="10.5" rx="1.5" />
      <path d="M3.5 13.5h17" />
      <path d="M12 9v10.5" />
      <path d="M12 9c-1.4 0-3.2-.9-3.2-2.75A2.25 2.25 0 0 1 11 4c1 0 1.6.75 1.6 1.5m-.6 3.5c1.4 0 3.2-.9 3.2-2.75A2.25 2.25 0 0 0 13 4c-1 0-1.6.75-1.6 1.5" />
    </>
  ),
  attendance: (
    <>
      <circle cx="12" cy="12.5" r="8" />
      <path d="M12 8v4.5l3 2" />
      <path d="M9 3.5h6" />
    </>
  ),
  users: (
    <>
      <path d="M12 3.5 4 6.75V11c0 5 3.4 8.3 8 9.5 4.6-1.2 8-4.5 8-9.5V6.75L12 3.5Z" />
      <path d="M9.25 12.25 11 14l3.75-4" />
    </>
  ),
  activity: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  server: (
    <>
      <rect x="3.5" y="4" width="17" height="7" rx="1.5" />
      <rect x="3.5" y="13" width="17" height="7" rx="1.5" />
      <path d="M7 7.5h.01M7 16.5h.01M11 7.5h6M11 16.5h6" />
    </>
  ),
  "arrow-right": <path d="M5 12h14M13 6l6 6-6 6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M20 20l-4.5-4.5" />
    </>
  ),
  download: (
    <>
      <path d="M12 3.5v11.5m0 0 4-4m-4 4-4-4" />
      <path d="M4.5 17v2a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  "chevron-left": <path d="M15 6l-6 6 6 6" />,
  "chevron-right": <path d="M9 6l6 6-6 6" />,
  upload: (
    <>
      <path d="M12 15.5V4m0 0 4 4m-4-4-4 4" />
      <path d="M4.5 17v2a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2" />
    </>
  ),
  spinner: (
    <>
      <circle cx="12" cy="12" r="8.5" opacity={0.25} />
      <path d="M20.5 12A8.5 8.5 0 0 0 12 3.5" />
    </>
  ),
  "file-pdf": (
    <>
      <path d="M6 3.5h8.5L19 8v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" />
      <path d="M14.5 3.5V8H19" />
      <path d="M8 15.25h1.1a1.1 1.1 0 1 0 0-2.2H8v4.4M12 13.05v4.4h.9a1.6 1.6 0 0 0 1.6-1.6v-1.2a1.6 1.6 0 0 0-1.6-1.6H12Zm4.5 0v4.4m0-4.4h1.75M16.5 15.25h1.5" />
    </>
  ),
  sort: <path d="M8 9l4-4.5L16 9M8 15l4 4.5 4-4.5" />,
  edit: (
    <>
      <path d="M15.5 4.5 19.5 8.5 8 20H4v-4Z" />
      <path d="M13.5 6.5l4 4" />
    </>
  ),
  trash: (
    <>
      <path d="M5 7h14M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-9 0 .75 12a1 1 0 0 0 1 .95h6.5a1 1 0 0 0 1-.95L18 7" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="6" rx="7.5" ry="3" />
      <path d="M4.5 6v12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6" />
      <path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3" />
    </>
  ),
  assets: (
    <>
      <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="M4 7.5 12 12l8-4.5M12 12v9" />
      <path d="m8 5.25 8 4.5" />
    </>
  ),
  check: <path d="M5 13l4.5 4.5L19 7" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.5" />
      <path d="M15 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v7.5A1.5 1.5 0 0 0 6 15h2.5" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15.5" r="3.5" />
      <path d="M10.5 13 18 5.5M15.5 8 18 5.5M18 5.5 20.5 8" />
    </>
  ),
  documents: (
    <>
      <path d="M14 3H7a1.5 1.5 0 0 0-1.5 1.5v15A1.5 1.5 0 0 0 7 21h10a1.5 1.5 0 0 0 1.5-1.5V7.5L14 3Z" />
      <path d="M14 3v4.5h4.5M9 12h6M9 15.5h6M9 8.5h2" />
    </>
  ),
  training: (
    <>
      <path d="M2.5 9 12 4.5 21.5 9 12 13.5 2.5 9Z" />
      <path d="M6.5 11v4.5c0 1.38 2.46 2.5 5.5 2.5s5.5-1.12 5.5-2.5V11M21.5 9v5" />
    </>
  ),
  question: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.5 9.75a2.5 2.5 0 1 1 3.6 2.25c-.7.35-1.1.9-1.1 1.75M12 16.5h.01" />
    </>
  ),
  exam: (
    <>
      <path d="M9 5H6.5A1.5 1.5 0 0 0 5 6.5v13A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 17.5 5H15" />
      <rect x="9" y="3" width="6" height="4" rx="1" />
      <path d="m8 11.5 1 1 1.75-2M8 16.5l1 1 1.75-2M13.5 12H16M13.5 17H16" />
    </>
  ),
  chart: <path d="M4 4v16h16M8.5 16v-4M12.5 16V8M16.5 16v-6" />,
  // Sao 5 cánh - mặc định chỉ viền; thêm class "fill-current" để tô đặc
  star: (
    <path d="M12 3.5l2.6 5.27 5.82.85-4.21 4.1.99 5.79L12 16.77l-5.2 2.74.99-5.79-4.21-4.1 5.82-.85L12 3.5Z" />
  ),
  refresh: (
    <>
      <path d="M19.5 12a7.5 7.5 0 0 1-12.9 5.2M4.5 12a7.5 7.5 0 0 1 12.9-5.2" />
      <path d="M17.5 3v3.8h-3.8M6.5 21v-3.8h3.8" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.4 7.5 9.5 4.3-1.1 7.5-4.9 7.5-9.5V6L12 3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  folder: (
    <path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4.38l2 2.5H19A1.5 1.5 0 0 1 20.5 9.5v8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5V7Z" />
  ),
  image: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <circle cx="9" cy="10" r="1.75" />
      <path d="M4 17l5-4 3.5 2.75L16 12l4.5 4.5" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1.25 1.25" />
      <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1.25-1.25" />
    </>
  ),
  history: (
    <>
      <path d="M4 12a8 8 0 1 0 2.35-5.65L4 8.7" />
      <path d="M4 4.5v4.2h4.2M12 8v4.5l3 1.75" />
    </>
  ),
  maximize: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  minimize: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="1.5" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="1.5" />
      <path d="M8 10.5V7a4 4 0 0 1 7.6-1.7" />
    </>
  ),
  lightbulb: (
    <>
      <path d="M9 18h6M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.6.46 1.1 1.2 1.1 2V16h5v-.2c0-.8.5-1.54 1.1-2A6 6 0 0 0 12 3Z" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  alert: (
    <>
      <path d="M12 9v4.5M12 17h.01" />
      <path d="M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    </>
  ),
  more: <path d="M5.5 12h.01M12 12h.01M18.5 12h.01" strokeWidth={3} />,
  filter: <path d="M4 6.5h16M7 12h10M10 17.5h4" />,
  trophy: (
    <>
      <path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0V4Z" />
      <path d="M7.5 5.5H4.5V7a3 3 0 0 0 3 3M16.5 5.5h3V7a3 3 0 0 1-3 3M12 14v3.5M8.5 20.5h7M9.5 20.5c0-1.7 1-3 2.5-3s2.5 1.3 2.5 3" />
    </>
  ),
  logout: (
    <>
      <path d="M14 4.5H6.5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1H14" />
      <path d="M10.5 12H20M16.5 8.5 20 12l-3.5 3.5" />
    </>
  ),
};

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
}

export function Icon({ name, className, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
