// About (Help › About Malachite, the rail's Help): the version, the hub format and Paperboat's, as the server said
// them when it opened, and the credits.
import { About, HelpScope } from "@paperboatlab/ui";
import { CREDITS } from "./credits.ts";
import { HELP } from "./help.ts";
import { useDialogs } from "./state/context.tsx";

declare const __VERSION__: string, __COMMIT__: string; // scripts/build.ts

export function AboutDialog() {
  const { about, setAbout } = useDialogs();
  return (
    about && (
      <HelpScope id={HELP.about}>
        <About
          app="malachite"
          role="The hub of your work: notes, cells and every app's files"
          version={__VERSION__}
          paperboat={about.paperboat}
          repo="paperboatlab/malachite"
          credits={CREDITS}
          onClose={() => setAbout(null)}
          info={
            [about.format && `hub format ${about.format}`, __COMMIT__ && `commit ${__COMMIT__}`]
              .filter(Boolean)
              .join(" · ") || undefined
          }
        />
      </HelpScope>
    )
  );
}
