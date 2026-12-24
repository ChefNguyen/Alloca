package com.alloca.booking.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

import com.alloca.booking.repository.InvitationQueue;
import com.alloca.booking.repository.InvitationQueue.Delivery;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import jakarta.mail.internet.MimeMultipart;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;

class GuestInvitationJobTest {
    private final InvitationQueue queue = mock(InvitationQueue.class);
    private final JavaMailSender sender = mock(JavaMailSender.class);
    private final MimeMessage message = new MimeMessage(Session.getInstance(new Properties()));
    private final Delivery guest = new Delivery(UUID.randomUUID(), UUID.randomUUID(), "a@example.test", "Room 1",
            "Review, plan;\r\nATTENDEE:fake" + "Đ".repeat(80), Instant.EPOCH, Instant.EPOCH.plusSeconds(3600), false, 1);

    private GuestInvitationJob job() throws Exception {
        when(sender.createMimeMessage()).thenReturn(message);
        when(queue.claim()).thenReturn(Optional.of(guest)).thenReturn(Optional.empty());
        return new GuestInvitationJob(queue, sender, Clock.systemUTC(), ZoneId.of("Asia/Ho_Chi_Minh"), "calendar@example.test");
    }

    @Test void sendsOnePrivateAttachmentWithEscapedFoldedContent() throws Exception {
        job().dispatch();
        verify(sender).send(message);
        verify(queue).sent(guest);
        assertThat(message.getAllRecipients()).hasSize(1);
        var part = ((MimeMultipart) message.getContent()).getBodyPart(1);
        String content = new String(part.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertThat(content).contains("METHOD:REQUEST", "DTSTART:19700101T000000Z", "Review\\, plan\\;\\nATTENDEE:fake")
                .doesNotContain("\r\nATTENDEE:fake");
        content.lines().forEach(line -> assertThat(line.getBytes(StandardCharsets.UTF_8).length).isLessThanOrEqualTo(75));
    }

    @Test void failedDeliveryDoesNotMarkTheLeaseSent() throws Exception {
        doThrow(new MailSendException("offline")).when(sender).send(message);
        job().dispatch();
        verify(queue, never()).sent(any());
    }
}
