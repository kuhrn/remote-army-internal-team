<header class="site-header">
    <div class="container-wide site-header-inner">
        @include('partials.co-brand')
        <button class="mobile-nav-toggle" type="button" aria-label="Toggle menu" aria-expanded="false" aria-controls="public-navigation" data-mobile-toggle><span class="sr-only">Menu</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
        <nav id="public-navigation" class="site-nav" aria-label="Main navigation" data-mobile-nav>
            <a class="nav-link" href="{{ route('home') }}#how-it-works">How it works</a>
            <a class="nav-link" href="{{ route('privacy') }}">Privacy</a>
            <a class="nav-link nav-cta" href="{{ route('apply') }}">Apply now @include('partials.icon', ['name' => 'arrow'])</a>
        </nav>
    </div>
</header>
