<template>
  <section id="modes" class="scroll-mt-20">
    <div class="shell">
      <div class="section-y grid gap-10 border-t border-line lg:grid-cols-[1fr_2fr] lg:gap-12">
        <div class="max-w-2xl">
          <h2 id="modes-title" class="m-0 text-headline font-700 tracking-tight">
            {{ $t('marketing.modes.title') }}
          </h2>
          <p class="m-0 mt-4 lede">{{ $t('marketing.modes.subtitle') }}</p>
        </div>

        <div class="min-w-0">
          <!-- Below 640 px each row is a stack. Changing `display` drops the table roles in some
             browsers, so every role is written out. -->
          <table
            role="table"
            aria-labelledby="modes-title"
            class="w-full border-collapse text-start text-base max-sm:block"
          >
            <thead role="rowgroup" class="max-sm:sr-only">
              <tr role="row" class="border-b border-line">
                <th
                  v-for="column in columns"
                  :key="column"
                  role="columnheader"
                  scope="col"
                  class="py-3 pe-4 text-start font-500 text-muted last:pe-0"
                >
                  {{ $t(`marketing.modes.columns.${column}`) }}
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup" class="max-sm:block">
              <tr
                v-for="row in modeRows"
                :key="row.id"
                role="row"
                class="border-b border-line align-top max-sm:flex max-sm:flex-col max-sm:gap-2 max-sm:py-4"
              >
                <th role="rowheader" scope="row" class="py-4 pe-4 text-start max-sm:p-0">
                  <code v-for="mode in row.modes" :key="mode" class="block font-mono font-700">{{
                    mode
                  }}</code>
                </th>
                <td role="cell" class="py-4 pe-4 max-sm:p-0 sm:w-44">
                  <!-- A screen reader already reads the column header with the cell. -->
                  <span aria-hidden="true" class="block text-muted sm:hidden">{{
                    $t('marketing.modes.columns.writes')
                  }}</span>
                  {{ $t(`marketing.modes.rows.${row.id}.writes`) }}
                </td>
                <td role="cell" class="py-4 max-sm:p-0">
                  <InlineCode :text="$t(`marketing.modes.rows.${row.id}.does`)" />
                </td>
              </tr>
            </tbody>
          </table>

          <NuxtLink
            class="mt-4 min-h-11 inline-flex items-center btn-link underline underline-offset-2"
            :to="links.safety"
            external
            target="_blank"
            rel="noreferrer"
          >
            {{ $t('marketing.modes.safety') }}
          </NuxtLink>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { modeRows } from '~~/config/content';

const columns = ['mode', 'writes', 'does'] as const;
</script>
