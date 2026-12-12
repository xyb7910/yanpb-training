import { startTransition, type FormEvent } from "react";

// These actions return field errors instead of throwing. React would otherwise
// reset uncontrolled fields even on validation failures, losing the draft.
export function submitDraft(dispatch: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => dispatch(data));
  };
}
