<template>
  <section class="max-w-md flex flex-col gap-4">
    <h2 class="m-0 text-sm font-700">{{ $t('auth.settings.preferences.title') }}</h2>

    <CzField :label="$t('auth.settings.preferences.theme')">
      <template #default="field">
        <CzSelect v-model="theme" v-bind="field" :options="themes" />
      </template>
    </CzField>

    <CzField :label="$t('auth.settings.preferences.language')">
      <template #default="field">
        <CzSelect v-model="language" v-bind="field" :options="languages" />
      </template>
    </CzField>

    <div>
      <h3 class="m-0 text-xs font-650">{{ $t('common.build.label') }}</h3>
      <BuildEnvironment />
    </div>
  </section>
</template>

<script setup lang="ts">
import { locales } from '@code-zero/i18n';
import type { LocaleCode } from '@code-zero/i18n';

const { t, locale, setLocale } = useI18n();
const colorMode = useColorMode();

const themes = computed(() => [
  { value: 'system', label: t('auth.settings.preferences.themes.system') },
  { value: 'light', label: t('auth.settings.preferences.themes.light') },
  { value: 'dark', label: t('auth.settings.preferences.themes.dark') },
]);
const languages = Object.entries(locales).map(([code, definition]) => ({
  value: code,
  label: definition.label,
}));

const theme = computed<string>({
  get: () => colorMode.preference,
  set: (next) => {
    colorMode.preference = next;
  },
});
const language = computed<string>({
  get: () => locale.value,
  set: (next) => {
    if (next !== locale.value) void setLocale(next as LocaleCode);
  },
});
</script>
