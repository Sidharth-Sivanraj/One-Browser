const paths = {
  camera:'M4 6h3l2-3h6l2 3h3q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2Zm12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  star:'M12 2l3 6.4 7 1-5 5 1.2 7L12 18l-6.2 3.4 1.2-7-5-5 7-1Z',
  saved:'M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z',
  volume:'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q7 7 0 14',
  quiet:'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6',
  silent:'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
  skip:'M3 5l9 7-9 7zM12 5l9 7-9 7z',
  music:'M9 18V5L21 2v13M9 8l12-3M9 18a3.5 3.1 0 1 1-7 0 3.5 3.1 0 1 1 7 0M21 15a3.5 3.1 0 1 1-7 0 3.5 3.1 0 1 1 7 0',
  play:'M7 4l13 8-13 8Z',pause:'M7 5h3v14H7zM15 5h3v14h-3z',
  prev:'M5 5v14M19 5L8 12l11 7Z',next:'M19 5v14M5 5l11 7-11 7Z',
  expand:'M14 4h6v6m0-6-7 7M4 14v6h6m-6 0 7-7',
  x:'M6 6l12 12M18 6L6 18',plus:'M5 12h14M12 5v14',minus:'M4 12h16',square:'M5 5h14v14H5z',
  back:'M20 12H4m7-7-7 7 7 7',forward:'M4 12h16m-7-7 7 7-7 7',
  home:'M3 10l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8.5 11.6l2.4 2.4 4.9-5',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0zM16 16l5 5',
  book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1zM12 6v14',
  float:'M21 9V5q0-1-1-1H4q-1 0-1 1v14q0 1 1 1h4m4-8h9v8h-9zM6 7l3 3m-3 0h3V7',
  piece:'M9 4a3 3 0 0 1 6 0v1h4v5h1a2.6 2.6 0 0 1 0 5h-1v5h-5a3 3 0 1 0-6 0H4v-5a3 3 0 1 0 0-6V5h5z',
  reload:'M20 10A8.4 8.4 0 1 0 19 16M20 4v6h-6',menu:'M4 6h16M4 12h16M4 18h16',
  tune:'M3 7h4m4 0h10M3 17h11m4 0h3M7 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0m7 10a2 2 0 1 0 4 0 2 2 0 0 0-4 0',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  globe:'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  tabs:'M3 4h13v13H3zM8 21h13V9',check:'M4 12l5 5L20 6',alert:'M12 3L2 21h20zM12 10v4m0 3v.1',
  edit:'M4 20l4-1L21 6l-3-3L5 16zM15 6l3 3'
};
const mark = '<svg class="mark" viewBox="0 0 64 64"><path fill-rule="evenodd" d="M32 2a30 30 0 1 0 .01 0ZM32 13.5a18.5 18.5 0 1 0 .01 0Z"/><path d="M2 49Q38 48 58 7Q49 51 8 55Z"/></svg>';
const icon = name => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+paths[name]+'"/></svg>';
const brands = {
  YouTube:'<rect fill="#ff0033" x="1" y="5" width="30" height="22" rx="6"/><path fill="white" d="M13 10.5v11l9-5.5Z"/>',
  Twitch:'<path fill="#9146ff" d="M5 2h25v18l-7 7h-6l-4 4h-4v-4H2V8Z"/><path fill="white" d="M8 5h19v13l-5 5h-5l-4 4v-4H8Z"/><path fill="#9146ff" d="M14 9h2.5v8H14zm7 0h2.5v8H21z"/>',
  Reddit:'<circle fill="#ff4500" cx="16" cy="16" r="15.5"/><path d="M16 14l2-8 6 1.5" stroke="white" stroke-width="1.6"/><g fill="white"><circle cx="24" cy="7.5" r="2.3"/><circle cx="7" cy="16" r="3"/><circle cx="25" cy="16" r="3"/><ellipse cx="16" cy="19" rx="10" ry="7"/></g><g fill="#ff4500"><circle cx="12" cy="18" r="1.8"/><circle cx="20" cy="18" r="1.8"/></g><path d="M12 22q4 3 8 0" stroke="#ff4500" stroke-width="1.4"/>',
  Wikipedia:'<text x="0" y="26" font-family="Georgia,serif" font-size="32" fill="#18181a">W</text>',
  GitHub:'<path fill="#16151c" d="M16 1A15 15 0 0 0 11 30.2c.8.1 1-.3 1-.7v-2.9c-4.2 1-5.1-1.8-5.1-1.8-.7-1.8-1.7-2.2-1.7-2.2-1.4-1 .1-1 .1-1 1.5.1 2.3 1.6 2.3 1.6 1.4 2.4 3.6 1.7 4.5 1.3.1-1 .5-1.7 1-2.1-3.4-.4-6.9-1.7-6.9-7.5 0-1.6.6-3 1.6-4.1-.2-.4-.7-2 .2-4.1 0 0 1.3-.4 4.2 1.6a14.6 14.6 0 0 1 7.6 0c2.9-2 4.2-1.6 4.2-1.6.9 2.1.4 3.7.2 4.1 1 1.1 1.6 2.5 1.6 4.1 0 5.8-3.6 7.1-7 7.5.6.5 1.2 1.5 1.2 3v4.1c0 .4.2.8 1 .7A15 15 0 0 0 16 1Z"/>'
};
