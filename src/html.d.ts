declare module '*.html' {
  const bundle: import('bun').HTMLBundle;
  export default bundle;
}

declare module '*.css';

declare module '*.mp4' {
  const url: string;
  export default url;
}

declare module '*.mp3' {
  const url: string;
  export default url;
}

declare module '*.png' {
  const url: string;
  export default url;
}

interface Window {
  foundryDesktop?: {
    isDesktop: boolean;
    isDev: boolean;
    platform: string;
  };
}
