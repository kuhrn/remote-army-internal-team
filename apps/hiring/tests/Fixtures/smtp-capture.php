<?php
// Loopback-only SMTP fixture. Never relays mail to a real mailbox.
$server = stream_socket_server('tcp://127.0.0.1:0', $errno, $error);
if (! $server) { fwrite(STDERR, 'Cannot start SMTP fixture.'); exit(1); }
echo stream_socket_get_name($server, false).PHP_EOL; flush();
$client = stream_socket_accept($server, 10);
if (! $client) { fclose($server); exit(2); }
stream_set_timeout($client, 10);
fwrite($client, "220 localhost test SMTP\r\n");
while (($line = fgets($client)) !== false) {
    $command = strtoupper(strtok(trim($line), ' '));
    if ($command === 'EHLO' || $command === 'HELO') {
        fwrite($client, "250 localhost\r\n");
    } elseif ($command === 'MAIL' || $command === 'RCPT' || $command === 'RSET' || $command === 'NOOP') {
        fwrite($client, "250 OK\r\n");
    } elseif ($command === 'DATA') {
        fwrite($client, "354 End with a dot\r\n");
        $message = '';
        while (($part = fgets($client)) !== false && rtrim($part, "\r\n") !== '.') {
            $message .= str_starts_with($part, '..') ? substr($part, 1) : $part;
        }
        if (($argv[2] ?? 'accept') === 'reject') {
            fwrite($client, "550 Synthetic test rejection\r\n");
        } else {
            file_put_contents($argv[1], $message);
            fwrite($client, "250 Accepted for local capture only\r\n");
        }
    } elseif ($command === 'QUIT') {
        fwrite($client, "221 Goodbye\r\n");break;
    } else {
        fwrite($client, "502 Unsupported test command\r\n");
    }
}
fclose($client);fclose($server);
