@php($name = $name ?? 'dot')
@switch($name)
    @case('arrow')
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11M10 5l5 5-5 5"/></svg>
        @break
    @case('arrow-up')
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4M5 9l5-5 5 5"/></svg>
        @break
    @case('check')
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 10 4 4 8-9"/></svg>
        @break
    @case('clock')
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 6v4l2.5 2"/></svg>
        @break
    @case('grid')
        <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="3" y="3" width="5" height="5" rx="1"/><rect x="12" y="3" width="5" height="5" rx="1"/><rect x="3" y="12" width="5" height="5" rx="1"/><rect x="12" y="12" width="5" height="5" rx="1"/></svg>
        @break
    @case('info')
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M10 9v4M10 6.5v.1"/></svg>
        @break
    @case('link')
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 12 12 8M6.5 14.5l-1 1a3 3 0 0 1-4-4l3-3a3 3 0 0 1 4 0M13.5 5.5l1-1a3 3 0 0 1 4 4l-3 3a3 3 0 0 1-4 0"/></svg>
        @break
    @case('logout')
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M8 3H4.5A1.5 1.5 0 0 0 3 4.5v11A1.5 1.5 0 0 0 4.5 17H8M11 6l4 4-4 4M15 10H7"/></svg>
        @break
    @case('mail')
        <svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="4" width="15" height="12" rx="2"/><path d="m3 5 7 5 7-5"/></svg>
        @break
    @case('phone')
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3.5 8 3l1.5 4-1.8 1.2a12.5 12.5 0 0 0 4.1 4.1l1.2-1.8 4 1.5-.5 2a2 2 0 0 1-2.2 1.5A13.5 13.5 0 0 1 4.5 5.7 2 2 0 0 1 6 3.5Z"/></svg>
        @break
    @case('search')
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5"/><path d="m12.5 12.5 4 4"/></svg>
        @break
    @case('spark')
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m10 2 1.3 5.4L17 9l-5.7 1.6L10 16l-1.3-5.4L3 9l5.7-1.6L10 2ZM16 14l.5 2 2 .5-2 .5-.5 2-.5-2-2-.5 2-.5.5-2Z"/></svg>
        @break
    @case('star')
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m10 3 2.1 4.4 4.9.7-3.5 3.4.8 4.9-4.3-2.3-4.3 2.3.8-4.9L3 8.1l4.9-.7L10 3Z"/></svg>
        @break
    @case('users')
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="7" cy="7" r="2.5"/><path d="M2.5 16c.4-2.5 2-4 4.5-4s4.1 1.5 4.5 4M13 5.5a2.3 2.3 0 0 1 0 4.5M14 12c2.1.3 3.3 1.6 3.5 4"/></svg>
        @break
    @default
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="2"/></svg>
@endswitch
