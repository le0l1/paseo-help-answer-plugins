Compact reply suggestions for Paseo on mobile and desktop. Each outlined button displays the full reply and wraps to fit the screen. Tapping sends exactly that text directly to the current conversation. Existing composer drafts and attachments are preserved.

Requires Paseo 0.15.0 or newer on daemon and client, and a signed-in provider. Pick an enabled provider and one of its models directly in settings, or reuse host metadata models. Existing language, count, context and prompt settings are preserved. Use /replies for an existing conversation.

Sending disables the suggestion buttons. A shared delivery lock prevents repeated taps or another device from sending the same batch twice. If acknowledgement is uncertain, check the conversation before continuing.

Suggestions expire on new turns. Recent user and assistant text is sent to the configured prediction model and consumes its normal allowance.

Collapsed suggestions keep an Expand button. Both cached and new suggestions obey the current suggestion count. Mobile buttons have a minimum 44-pixel touch target. The suggestion bar keeps 16 pixels of space above the composer.

Pi prediction uses the installed CLI and its existing account/model in a clean temporary directory, with tools, extensions, MCP, skills and project context disabled. The directory is removed after completion. Pi prediction creates no Paseo helper agents. Other providers retain the existing generation path.
