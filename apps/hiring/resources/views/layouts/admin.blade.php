<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Manrope:wght@500;600;700;800&display=swap" rel="stylesheet">
    <link rel="icon" type="image/png" href="{{ asset('images/remote-army-mark.png') }}">
    <title>{{ $title ?? 'Admin workspace · Remote Army PH' }}</title>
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
<body class="admin-body">
    <div class="admin-app">
        <aside class="admin-sidebar">
            <a href="{{ route('admin.dashboard') }}" class="admin-brand co-brand ra-brand">
                <img class="ra-brand-logo" src="{{ asset('images/remote-army-mark.png') }}" alt="" width="38" height="38">
                <span class="co-brand-copy"><span class="brand-name">Remote Army PH</span><span class="brand-partner">Hiring workspace</span></span>
            </a>
            <div class="sidebar-rule"></div>
            <nav class="sidebar-nav" aria-label="Admin navigation">
                <p class="sidebar-label">Workspace</p>
                <a href="{{ route('admin.dashboard') }}" class="sidebar-link {{ request()->routeIs('admin.dashboard') ? 'is-active' : '' }}">
                    @include('partials.icon', ['name' => 'grid'])
                    <span>Dashboard</span>
                </a>
                <a href="{{ route('admin.applicants.index') }}" class="sidebar-link {{ request()->routeIs('admin.applicants.*') ? 'is-active' : '' }}">
                    @include('partials.icon', ['name' => 'users'])
                    <span>Applications</span>
                </a>
                @if (! auth()->user()->must_change_password)
                    @can('edit-status-messages')
                    <a href="{{ route('admin.status-settings.index') }}" class="sidebar-link {{ request()->routeIs('admin.status-settings.*') ? 'is-active' : '' }}">@include('partials.icon', ['name' => 'grid'])<span>Status Settings</span></a>
                    @endcan
                @endif
                @if (! auth()->user()->must_change_password && auth()->user()->canManageUsers())
                    <p class="sidebar-label sidebar-label-secondary">Administration</p>
                    <a href="{{ route('admin.users.index') }}" class="sidebar-link {{ request()->routeIs('admin.users.*') ? 'is-active' : '' }}">
                        @include('partials.icon', ['name' => 'users'])
                        <span>User Management</span>
                    </a>
                    <a href="{{ route('admin.email-settings.edit') }}" class="sidebar-link {{ request()->routeIs('admin.email-settings.*') ? 'is-active' : '' }}">@include('partials.icon', ['name' => 'grid'])<span>Email Settings</span></a>
                    <a href="{{ route('admin.activity.index') }}" class="sidebar-link {{ request()->routeIs('admin.activity.*') ? 'is-active' : '' }}">
                        @include('partials.icon', ['name' => 'grid'])
                        <span>Activity Logs</span>
                    </a>
                @endif
                <p class="sidebar-label sidebar-label-secondary">Account</p>
                <a href="{{ route('admin.account') }}" class="sidebar-link {{ request()->routeIs('admin.account*') ? 'is-active' : '' }}">
                    @include('partials.icon', ['name' => 'users'])
                    <span>My Account</span>
                </a>
            </nav>
            <div class="sidebar-footer">
                <div class="demo-user">
                    <span class="avatar avatar-admin">{{ collect(explode(' ', auth()->user()->name))->map(fn ($part) => substr($part, 0, 1))->take(2)->join('') }}</span>
                    <span><strong>{{ auth()->user()->name }}</strong><small>{{ auth()->user()->role?->label() ?? 'Administrator' }}</small></span>
                </div>
                <form method="POST" action="{{ route('admin.logout') }}">
                    @csrf
                    <button class="sidebar-logout" type="submit">
                        @include('partials.icon', ['name' => 'logout'])
                        <span>Log out</span>
                    </button>
                </form>
            </div>
        </aside>
        <div class="admin-main">
            <header class="admin-topbar">
                <div class="mobile-admin-brand">
                    <img class="ra-brand-logo" src="{{ asset('images/remote-army-mark.png') }}" alt="" width="32" height="32">
                    <span>Remote Army PH</span>
                </div>
                <span class="topbar-context">Hiring applications · Internal workspace</span>
                <a href="{{ route('home') }}" class="back-public-link">View public site <span aria-hidden="true">↗</span></a>
            </header>
            <main class="admin-content">
                @if (session('success'))
                    <div class="flash-message flash-success" role="status">@include('partials.icon', ['name' => 'check']) <span>{{ session('success') }}</span></div>
                @endif
                @if (session('info'))
                    <div class="flash-message flash-info" role="status">@include('partials.icon', ['name' => 'info']) <span>{{ session('info') }}</span></div>
                @endif
                @yield('content')
            </main>
        </div>
    </div>
    @if (! file_exists(public_path('build/manifest.json')))<script src="{{ asset('js/app.js') }}"></script>@endif
    @stack('scripts')
</body>
</html>
