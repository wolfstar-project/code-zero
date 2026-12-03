<!--
  Brand lockup: the square-cut mark beside the wordmark.

  API: no props. Attributes (including `class`) fall through to the root table.
  Laid out with tables rather than flex because Outlook's Word engine ignores flexbox.

  The mark is drawn in markup rather than linked as an image: mail clients do not render inline
  SVG reliably, and an image would need a hosted URL. It follows `logo-mark-light.svg` at 32px:
  an `ink` tile with 6px corners, two brackets and a rounded zero cut through it. The cuts take
  the `panel` colour, because the mark sits on the card and the SVG's mask shows that surface.
  Geometry, in px of the 32px tile: brackets 6 wide and 24 tall, the zero 10 by 14, 3px strokes.
-->
<template>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="border-collapse">
    <tbody>
      <tr>
        <td
          width="32"
          height="32"
          align="center"
          valign="middle"
          class="h-[32px] w-[32px] rounded-[6px] bg-[#16171A] p-0 text-center align-middle dark:bg-[#EDEDEE]"
        >
          <!-- Decorative: the wordmark beside it already says the same thing in plaintext. -->
          <NotPlaintext>
            <table
              role="presentation"
              cellpadding="0"
              cellspacing="0"
              border="0"
              align="center"
              class="mx-auto border-collapse"
            >
              <tbody>
                <tr>
                  <td valign="middle" class="p-0 align-middle text-[0px] leading-[0px]">
                    <div
                      class="h-[18px] w-[3px] border-[3px] border-r-0 border-solid border-[#F2F2EF] dark:border-[#191A1D]"
                    ></div>
                  </td>
                  <td width="1" class="w-px p-0 text-[0px] leading-[0px]"></td>
                  <td valign="middle" class="p-0 align-middle text-[0px] leading-[0px]">
                    <div
                      class="h-[8px] w-[4px] rounded-[4px] border-[3px] border-solid border-[#F2F2EF] dark:border-[#191A1D]"
                    ></div>
                  </td>
                  <td width="1" class="w-px p-0 text-[0px] leading-[0px]"></td>
                  <td valign="middle" class="p-0 align-middle text-[0px] leading-[0px]">
                    <div
                      class="h-[18px] w-[3px] border-[3px] border-l-0 border-solid border-[#F2F2EF] dark:border-[#191A1D]"
                    ></div>
                  </td>
                </tr>
              </tbody>
            </table>
          </NotPlaintext>
        </td>
        <td valign="middle" class="pl-[10px] align-middle">
          <span
            class="[font-family:'Schibsted_Grotesk',-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,Helvetica,Arial,sans-serif] text-[18px] leading-none font-bold tracking-[-0.01em] text-[#16171A] dark:text-[#EDEDEE]"
            >Code Zero</span
          >
        </td>
      </tr>
    </tbody>
  </table>
</template>
