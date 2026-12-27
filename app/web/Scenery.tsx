// The landscape is decorative. It never represents player locations.
export function Panorama() {
  return <svg aria-hidden="true" className="landscape" viewBox="0 0 940 264" preserveAspectRatio="xMaxYMax slice">
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#92d3ff"/><stop offset=".6" stopColor="#ffe6ba"/><stop offset="1" stopColor="#ffba88"/>
      </linearGradient>
      <linearGradient id="river" x2="0" y2="1">
        <stop stopColor="#ffc58c"/><stop offset=".5" stopColor="#84c6db"/><stop offset="1" stopColor="#3a89b3"/>
      </linearGradient>
      <g id="floor" fill="#34527a"><path d="M-38 0Q-7-4 0-15Q7-4 38 0L18 4v14h-36V4Z"/><path d="M-10 6v8M0 6v8M10 6v8" stroke="#e09a6c" strokeWidth="4"/></g>
      <g id="car">
        <rect width="156" height="48" rx="4" fill="#092d65"/>
        <rect x="26" y="-5" width="100" height="5" rx="2" fill="#456487"/>
        <path fill="#fcfaf0" d="M0 3h156v31H0z"/>
        <path fill="#ffac37" d="M0 30h156v5H0z"/>
        {[7,67,127].map(x=><g key={x} transform={'translate('+x+',0)'}>
          <path fill="#2563c4" d="M0 6h22v36H0z"/>
          <path d="M3 8h7v17H3zm10 0h6v17h-6z" fill="#142f57"/>
        </g>)}
        {[32,92].map(x=><g key={x} transform={'translate('+x+',0)'}>
          <rect y="7" width="32" height="19" rx="2" fill="#152f55"/>
          <path d="M0 7h24L7 26H0z" fill="#5389ad"/>
          <path d="M16 7v19" stroke="white"/>
        </g>)}
        <path fill="#0a2446" d="M10 46h30v6H10zm97 0h30v6h-30z"/>
      </g>
      <g id="pylon" stroke="#1a405f" strokeWidth="3"><path d="M0 0v-88m5 88v-88M-8-80h64M5-62l27-18M46-80v11"/></g>
    </defs>
    <path fill="url(#sky)" d="M0 0h940v264H0z"/>
    <circle cx="687" cy="88" r="59" fill="#ffefaf"/>
    <path stroke="#fff6da" strokeWidth="5" strokeLinecap="round" d="M433 35h93m-19-10h57m141 35h72m-348 18h55m381-39h88M593 105h80"/>
    <path fill="#88adca" d="M0 149l200-52 140 38 102-32 36 8 72-36 48 24 31-11 99 43 76-31 47 12 89-49v130H0z"/>
    <path fill="#5f87ac" d="M0 174l282-33 52 5 84-24 28 7 71-15 116 29 105-31 46 18 74-25 82-3v96H0z"/>
    <g fill="#466992">
      {Array.from({length:48},(_,i)=><rect key={i} x={i*21} y={138-i*13%31} width={17+i%7} height="65"/>)}
      <path d="M503 128l6-64h4l6 64zm-6-69h28l-6 11h-16zM504 54h14v5h-14zM509 34h3v20h-3z"/>
    </g>
    <g transform="translate(823 128)">
      <path d="M0-110V0" stroke="#34527a" strokeWidth="3"/>
      {[0,1,2,3,4].map(i=><use key={i} href="#floor" transform={'translate(0,'+(-i*17)+') scale('+(1-i*.1)+')'}/>)}
    </g>
    <path fill="url(#river)" d="M0 169h940v95H0z"/>
    <path fill="#ffe0a8" d="M675 172l-24 25h45l-27 24h34l-77 43h170l-79-29h51l-54-20h34l-35-43z"/>
    <path stroke="#fff5d5" strokeWidth="3" d="M590 246h56m-72-12h40m64 8h93m-21 9h45m-210 8h29"/>
    <g transform="translate(0 191) rotate(-5)">
      <path fill="#10365d" d="M0 52h965v14H0z"/>
      <path fill="none" stroke="#174169" strokeWidth="6" d="M0 98h965M0 66l55 30 55-30 55 30 55-30 55 30 55-30 55 30 55-30 55 30 55-30 55 30 55-30 55 30 55-30 55 30 55-30 55 30"/>
      <path d="M353 96v90m188-90v90m241-90v90" stroke="#15395e" strokeWidth="28"/>
      <use href="#pylon" x="430" y="52"/><use href="#pylon" x="889" y="52"/>
      <path d="M165-25q120 14 300 0 220 15 465 0M300-14h660M620 0l24-14 23 14" fill="none" stroke="#163453" strokeWidth="2"/>
      <use href="#car" x="251"/><use href="#car" x="409"/><use href="#car" x="567"/>
      <g transform="translate(725 0)">
        <path fill="#0d408d" d="M0 0h86q12 0 16 12l8 26-10 10H0z"/>
        <path fill="#fff6dc" d="M0 3h82v32H0z"/>
        <path fill="#122e53" d="M7 6h17v20H7zm32 0h14v20H39zm22 0h29q6 0 8 7l4 13H61z"/>
        <path d="M63 6h26L69 26h-6z" fill="#5191b4"/>
        <path fill="#ffac37" d="M0 30h105v5H0z"/>
        <path fill="#2862ae" d="M28 5h8v37h-8z"/>
        <path d="M11 48h20m43 0h19" stroke="#0a2446" strokeWidth="8"/>
        <path d="M70 39h8m18 0h8" stroke="#ffecab" strokeWidth="4"/>
      </g>
    </g>
    <path fill="#0a4660" d="M940 161l-36 40-10-10-30 36-15-12-35 19-15-6-42 36h183zM0 216l64-17 44 18 61-4 79 51H0z"/>
    <path fill="#102f51" d="M940 197l-40 26-11-9-42 35-9-8-54 23h156zM0 218l20 10 36-9 81 45H0z"/>
  </svg>;
}
