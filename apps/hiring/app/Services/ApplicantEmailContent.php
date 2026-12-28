<?php

namespace App\Services;

class ApplicantEmailContent
{
    // Named links only; other message content stays escaped plain text.
    private const LINKS = '~\[([^\]\r\n]+)\]\((https?://[^\s<>()"\x27]+)\)~u';

    public static function links(string $template): array
    {
        preg_match_all(self::LINKS, $template, $matches);

        return $matches[0];
    }

    public static function html(string $message, array $allowedLinks = []): string
    {
        preg_match_all(self::LINKS, $message, $matches, PREG_SET_ORDER | PREG_OFFSET_CAPTURE);
        $html = '';
        $offset = 0;
        foreach ($matches as $match) {
            [$source, $position] = $match[0];
            $html .= e(substr($message, $offset, $position - $offset));
            $url = $match[2][0];
            $html .= in_array($source, $allowedLinks, true) && filter_var($url, FILTER_VALIDATE_URL)
                ? '<a href="'.e($url).'" target="_blank" rel="noopener noreferrer" style="color:#185abc;text-decoration:underline;font-weight:600">'.e($match[1][0]).'</a>'
                : e($source);
            $offset = $position + strlen($source);
        }

        return $html.e(substr($message, $offset));
    }

    public static function text(string $message, array $allowedLinks = []): string
    {
        return preg_replace_callback(self::LINKS, fn ($match) => in_array($match[0], $allowedLinks, true) && filter_var($match[2], FILTER_VALIDATE_URL)
            ? $match[1].' ('.$match[2].')' : $match[0], $message);
    }
}
