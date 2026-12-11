package com.alloca.notification.service;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import com.alloca.common.exception.ApiException;
import com.alloca.notification.repository.NotificationRepository;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class NotificationQueryServiceTest {
    private final NotificationRepository repository = mock(NotificationRepository.class);
    private final NotificationQueryService service = new NotificationQueryService(repository, Clock.fixed(Instant.EPOCH, ZoneOffset.UTC));
    @Test void markOtherUsersOrMissingNotificationReturns404() {
        UUID owner = UUID.randomUUID(), id = UUID.randomUUID();
        when(repository.findByIdAndUserId(id, owner)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.markRead(owner, id)).isInstanceOf(ApiException.class)
                .satisfies(e -> assertThat(((ApiException)e).getStatus().value()).isEqualTo(404));
        verify(repository).markRead(id, owner, Instant.EPOCH);
    }
    @Test void paginationAndSortAreValidated() {
        UUID owner = UUID.randomUUID();
        assertThatThrownBy(() -> service.list(owner, null, null, -1, 20, null)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.list(owner, null, null, 0, 101, null)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.list(owner, null, null, 0, 20, "userId,asc")).isInstanceOf(ApiException.class);
    }
    @Test void readAllOnlyUsesCurrentUser() {
        UUID owner = UUID.randomUUID(); service.markAllRead(owner);
        verify(repository).markAllRead(owner, Instant.EPOCH);
    }
}
