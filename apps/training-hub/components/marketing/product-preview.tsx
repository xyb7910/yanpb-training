/** A graph on three isometric planes. No sample student or institution data. */
export function ProductPreview() {
  const nodes = [
    [148, 174],
    [244, 121],
    [328, 163],
    [435, 149],
    [373, 223],
    [250, 227],
    [322, 267],
  ];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 600 470"
      className="mx-auto w-full max-w-[38rem] overflow-visible"
    >
      <defs>
        <pattern id="lattice" width="96" height="52" patternUnits="userSpaceOnUse">
          <path
            d="M0 0 96 52M96 0 0 52"
            fill="none"
            stroke="var(--beam)"
            strokeOpacity=".27"
            strokeWidth=".75"
          />
          <circle cx="48" cy="26" r="1.6" fill="var(--beam)" />
        </pattern>
        <linearGradient id="plate" x2=".85" y2="1">
          <stop stopColor="var(--beam)" stopOpacity=".65" />
          <stop offset=".5" stopColor="var(--depth)" stopOpacity=".95" />
          <stop offset="1" stopColor="var(--sky)" stopOpacity=".85" />
        </linearGradient>
        <linearGradient id="rim">
          <stop stopColor="var(--beam)" />
          <stop offset=".48" stopColor="var(--ice)" />
          <stop offset=".55" stopColor="var(--beam)" />
          <stop offset="1" stopColor="var(--signal)" />
        </linearGradient>
        <filter id="halo" x="-80%" y="-80%" width="260%" height="260%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <path
          id="plane"
          d="M83 172 284 63Q300 54 316 63L517 172Q533 181 517 190L316 299Q300 308 284 299L83 190Q67 181 83 172Z"
        />
        <path id="route" d="M148 174 244 121 328 163 435 149 373 223 322 267" />
      </defs>
      <g fill="none" stroke="var(--beam)" strokeWidth="1" opacity=".38">
        {Array.from({ length: 9 }, (_, i) => (
          <path
            key={i}
            d="M-8 48 608 382 M608 48 -8 382"
            transform={`translate(0 ${i * 44 - 145})`}
            strokeDasharray="3 6"
          />
        ))}
      </g>
      {[118, 59, 0].map((dy, i) => (
        <g transform={`translate(0 ${dy})`} key={dy} opacity={0.56 + i * 0.22}>
          <use
            href="#plane"
            transform="translate(0 11)"
            fill="var(--depth)"
            stroke="var(--beam)"
            strokeWidth="2"
          />
          <use href="#plane" fill="url(#plate)" stroke="url(#rim)" strokeWidth="2" />
          <use href="#plane" fill="url(#lattice)" />
        </g>
      ))}
      <path
        d="M148 174 250 227 328 163 373 223 250 227 322 267M244 121 250 227"
        stroke="var(--ice)"
        strokeWidth="2"
        opacity=".65"
        fill="none"
      />
      <g fill="none" stroke="var(--signal)" strokeLinejoin="round">
        <use href="#route" strokeWidth="13" filter="url(#halo)" />
        <use href="#route" strokeWidth="4" />
      </g>
      {nodes.map(([x, y], i) => (
        <g
          key={x}
          transform={`translate(${x} ${y})`}
          fill={i === 5 ? "var(--ice)" : "var(--signal)"}
        >
          <ellipse rx="22" ry="14" filter="url(#halo)" />
          <ellipse rx="16" ry="10" fill="var(--sky)" stroke="currentColor" />
          <ellipse cy="-4" rx="11" ry="7" />
          <ellipse cy="-7" rx="9" ry="5" fill="var(--ice)" />
        </g>
      ))}
      <path
        d="M435 139V72H523M148 164V99H66M322 279V390H444"
        fill="none"
        stroke="var(--signal)"
        strokeDasharray="4 4"
      />
      {[
        [66, 99],
        [523, 72],
        [444, 390],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="4" fill="var(--signal)" />
      ))}
      <g fontFamily="monospace" fontSize="18" fill="var(--signal)">
        <text x="60" y="85">
          O(log n)
        </text>
        <text x="465" y="57">
          &lt;/&gt;
        </text>
        <text x="459" y="396">
          AC
        </text>
      </g>
    </svg>
  );
}
