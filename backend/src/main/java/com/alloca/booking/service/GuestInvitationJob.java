package com.alloca.booking.service;

import com.alloca.booking.repository.InvitationQueue;
import com.alloca.booking.repository.InvitationQueue.Delivery;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.InternetAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "spring.mail.host")
public class GuestInvitationJob {
    private static final Logger log = LoggerFactory.getLogger(GuestInvitationJob.class);
    private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
            .withZone(ZoneOffset.UTC);
    private final InvitationQueue queue;
    private final JavaMailSender sender;
    private final Clock clock;
    private final String from;
    private final DateTimeFormatter local;

    public GuestInvitationJob(InvitationQueue queue, JavaMailSender sender, Clock clock, ZoneId zone,
                              @Value("${alloca.invitations.from}") String from) throws MessagingException {
        this.queue = queue;
        this.sender = sender;
        this.clock = clock;
        this.from = new InternetAddress(from, true).getAddress();
        this.local = DateTimeFormatter.ofPattern("dd MMM yyyy HH:mm", Locale.ENGLISH).withZone(zone);
    }

    @Scheduled(fixedDelayString = "${alloca.invitations.interval-ms:10000}", scheduler = "invitationScheduler")
    public void dispatch() {
        for (int i = 0; i < 10; i++) {
            var next = queue.claim();
            if (next.isEmpty()) return;
            var item = next.get();
            try {
                send(item);
                queue.sent(item);
            } catch (MailException | MessagingException ex) {
                // A failed lease becomes eligible again in two minutes. Never log addresses or SMTP payloads.
                log.warn("Guest delivery failed for booking {} on attempt {}/5 ({})",
                        item.booking(), item.attempt(), ex.getClass().getSimpleName());
            }
        }
    }

    private void send(Delivery item) throws MessagingException {
        var message = sender.createMimeMessage();
        var helper = new MimeMessageHelper(message, MimeMessageHelper.MULTIPART_MODE_MIXED, "UTF-8");
        helper.setFrom(from);
        helper.setTo(item.email());
        String subject = item.cancellation() ? "Reservation cancelled" : "Reservation invitation";
        helper.setSubject("Alloca | " + subject);
        helper.setText(subject + "\n" + item.room() + "\n" + local.format(item.start()) + " – "
                + local.format(item.end()) + " (Vietnam time)");
        String method = item.cancellation() ? "CANCEL" : "REQUEST";
        String title = item.title() == null || item.title().isBlank() ? item.room() : item.title();
        StringBuilder calendar = new StringBuilder();
        for (String line : new String[] {
                "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Alloca//Room reservations//EN", "METHOD:" + method,
                "BEGIN:VEVENT", "UID:" + item.booking() + "@alloca", "DTSTAMP:" + UTC.format(clock.instant()),
                "DTSTART:" + UTC.format(item.start()), "DTEND:" + UTC.format(item.end()),
                "SEQUENCE:" + (item.cancellation() ? 1 : 0), "STATUS:" + (item.cancellation() ? "CANCELLED" : "CONFIRMED"),
                "ORGANIZER:mailto:" + from, "ATTENDEE:mailto:" + item.email(),
                "SUMMARY:" + escape(title), "LOCATION:" + escape(item.room()), "END:VEVENT", "END:VCALENDAR"
        }) {
            fold(calendar, line);
        }
        helper.addAttachment("reservation.ics", new ByteArrayResource(calendar.toString().getBytes(StandardCharsets.UTF_8)),
                "text/calendar; charset=UTF-8; method=" + method);
        sender.send(message);
    }

    private static String escape(String text) {
        return text.replace("\\", "\\\\").replace("\r\n", "\n").replace("\r", "\n")
                .replace("\n", "\\n").replace(",", "\\,").replace(";", "\\;");
    }

    // Fold at 75 octets, keeping multi-byte characters intact.
    private static void fold(StringBuilder out, String line) {
        int bytes = 0;
        for (int i = 0; i < line.length();) {
            int cp = line.codePointAt(i);
            int length = cp < 128 ? 1 : cp < 2048 ? 2 : cp < 65536 ? 3 : 4;
            if (bytes + length > 75) {
                out.append("\r\n ");
                bytes = 1;
            }
            out.appendCodePoint(cp);
            bytes += length;
            i += Character.charCount(cp);
        }
        out.append("\r\n");
    }
}
