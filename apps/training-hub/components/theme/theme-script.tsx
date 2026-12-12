const THEME_KEY = "yanpb-theme";

const script = `(function(){try{var k="${THEME_KEY}";var s=localStorage.getItem(k);var d=s==='dark'||(!s&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

/** Applies the persisted theme before first paint to avoid a flash of the wrong theme. */
export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

export { THEME_KEY };
