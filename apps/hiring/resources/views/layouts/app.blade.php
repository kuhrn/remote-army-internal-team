<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="description" content="Apply for opportunities with Remote Army PH. Share your experience and connect with our hiring team.">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Manrope:wght@500;600;700;800&display=swap" rel="stylesheet">
    <link rel="icon" type="image/png" href="{{ asset('images/remote-army-mark.png') }}">
    <title>{{ $title ?? 'Remote Army PH' }}</title>
    @if (file_exists(public_path('build/manifest.json')))
        @vite(['resources/css/app.css', 'resources/js/app.js'])
    @else
        <link rel="stylesheet" href="{{ asset('css/app.css') }}">
        <script src="https://cdn.tailwindcss.com"></script>
        <script>
            tailwind.config = { theme: { extend: { colors: { army: { ink: '#202719', forest: '#4b5524', leaf: '#c5d09c', mist: '#edf7f0', line: '#d9e5dc' } }, fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'], body: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'], heading: ['Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'] } } } };
        </script>
    @endif
    @stack('head')
</head>
<body class="site-body">
    @yield('body')
    @if (! file_exists(public_path('build/manifest.json')))<script src="{{ asset('js/app.js') }}"></script>@endif
    @stack('scripts')
</body>
</html>
