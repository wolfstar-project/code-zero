<template>
  <section class="max-w-2xl flex flex-col gap-4">
    <div class="flex items-center justify-between gap-3">
      <h2 class="m-0 text-sm font-700">{{ $t('auth.settings.sessions.title') }}</h2>
      <CzButton
        v-if="others.length > 0"
        class="max-md:h-11"
        :loading="revokeOthers.status.value === 'pending'"
        @click="onRevokeOthers"
      >
        {{ $t('auth.settings.sessions.revokeOthers') }}
      </CzButton>
    </div>

    <p v-if="errorMessage" class="m-0 text-xs text-danger" role="alert">{{ errorMessage }}</p>
    <p v-else-if="list.status.value !== 'success'" class="m-0 text-xs text-muted" role="status">
      {{ $t('auth.settings.sessions.loading') }}
    </p>

    <ul v-if="rows.length > 0" class="m-0 list-none border border-line p-0">
      <li
        v-for="row in rows"
        :key="row.id"
        class="flex items-center justify-between gap-3 border-b border-line px-3 py-2.5 last:border-b-0"
      >
        <div class="min-w-0">
          <p class="m-0 truncate text-xs font-650">
            {{ label(row.userAgent) }}
            <span v-if="row.current" class="ms-1 text-muted font-400">
              {{ $t('auth.settings.sessions.current') }}
            </span>
          </p>
          <p class="m-0 text-3xs text-muted">
            {{ $t('auth.settings.sessions.started') }}
            <NuxtTime
              :datetime="row.createdAt"
              year="numeric"
              month="short"
              day="numeric"
              hour="numeric"
              minute="numeric"
            />
          </p>
        </div>
        <CzButton
          v-if="!row.current"
          class="shrink-0 max-md:h-11"
          :aria-label="
            $t('auth.settings.sessions.revokeAria', {
              device: label(row.userAgent),
              started: startedAt(row),
            })
          "
          :loading="revoking === row.id"
          @click="onRevoke(row)"
        >
          {{ $t('auth.settings.sessions.revoke') }}
        </CzButton>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import { deviceParts } from '../utils/device';

interface SessionRow {
  id: string;
  token: string;
  userAgent: string | null;
  createdAt: string;
  current: boolean;
}

/**
 * The browsers and devices signed in as this user, from Better Auth's `listSessions`. Another
 * session can be revoked on its own or all at once; the current one has no control here, because
 * signing out of it is the account menu's job.
 */
const { session } = useUserSession();
const { t, locale } = useI18n();
const { localizeAuthError } = useAuthErrorMessage();

const list = useAuthClientAction((client) => client.listSessions);
const revoke = useAuthClientAction((client) => client.revokeSession);
const revokeOthers = useAuthClientAction((client) => client.revokeOtherSessions);
const revoking = ref<string | null>(null);

const rows = computed<SessionRow[]>(() =>
  (list.data.value?.data ?? [])
    .map((entry) => ({
      id: entry.id,
      token: entry.token,
      userAgent: entry.userAgent ?? null,
      createdAt: new Date(entry.createdAt).toISOString(),
      current: entry.id === session.value?.id,
    }))
    .toSorted(
      (a, b) => Number(b.current) - Number(a.current) || b.createdAt.localeCompare(a.createdAt),
    ),
);
const others = computed(() => rows.value.filter((row) => !row.current));

const failure = computed(() => list.error.value ?? revoke.error.value ?? revokeOthers.error.value);
const errorMessage = computed(() =>
  failure.value ? localizeAuthError(failure.value, 'auth.settings.errors.generic') : '',
);

function startedAt(row: SessionRow): string {
  return new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(row.createdAt),
  );
}

// "{browser} on {system}" is a message, not code, so the connecting word follows the language.
function label(userAgent: string | null): string {
  const parts = deviceParts(userAgent);
  if (parts?.browser && parts.system) {
    return t('auth.settings.sessions.device', { browser: parts.browser, system: parts.system });
  }
  return parts?.browser ?? parts?.system ?? t('auth.settings.sessions.unknownDevice');
}

/** A failed revoke stays on screen until the next action starts, then gives way to its result. */
function clearActionErrors(): void {
  revoke.error.value = null;
  revokeOthers.error.value = null;
}

onMounted(() => list.execute());

async function onRevoke(row: SessionRow): Promise<void> {
  if (row.current || revoking.value !== null) return;
  revoking.value = row.id;
  clearActionErrors();
  try {
    await revoke.execute({ token: row.token });
  } finally {
    revoking.value = null;
  }
  await list.execute();
}

async function onRevokeOthers(): Promise<void> {
  clearActionErrors();
  await revokeOthers.execute();
  await list.execute();
}
</script>
