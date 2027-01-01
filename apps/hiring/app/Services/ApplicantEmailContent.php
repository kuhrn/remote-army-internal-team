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
                ? '<a href="'.e($url).'" target="_blank" rel="noopener noreferrer" style="color:#4b531e;text-decoration:underline;font-weight:600">'.e($match[1][0]).'</a>'
                : e($source);
            $offset = $position + strlen($source);
        }

        return $html.e(substr($message, $offset));
    }

    /** The message as real paragraphs: Outlook ignores white-space:pre-wrap and would run the lines together. */
    public static function paragraphs(string $message, array $allowedLinks = []): string
    {
        $blocks = preg_split('/\n(?:[ \t]*\n)+/', trim(str_replace(["\r\n", "\r"], "\n", $message)));

        return implode("\n", array_map(fn ($block, $i) => '<p style="margin:0'.($i < count($blocks) - 1 ? ' 0 16px' : '').'">'.nl2br(self::html($block, $allowedLinks)).'</p>', $blocks, array_keys($blocks)));
    }

    /** The line an inbox shows beside the subject: the message without its greeting. */
    public static function preheader(string $message): string
    {
        $plain = preg_replace(self::LINKS, '$1', $message);

        return preg_replace('/^\s*(?:hi|hello|dear)\b[^\n]*\n+/i', '', $plain) ?: $plain;
    }

    public static function text(string $message, array $allowedLinks = []): string
    {
        return preg_replace_callback(self::LINKS, fn ($match) => in_array($match[0], $allowedLinks, true) && filter_var($match[2], FILTER_VALIDATE_URL)
            ? $match[1].' ('.$match[2].')' : $match[0], $message);
    }
}
