<template>
  <div class="mx-auto max-w-4xl w-full p-4 sm:p-6">
    <!-- The runtime records no Plan for an Organization, so there is no Plan name to show. -->
    <p class="m-0 text-xs text-ink">{{ $t('organizations.billing.none') }}</p>
    <p class="m-0 mt-2 text-xs text-muted">{{ $t('organizations.billing.devOnly') }}</p>
  </div>
</template>
