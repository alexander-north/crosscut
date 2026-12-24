import { Modal } from "./Modal";
import type { Projects } from "./projects";

export function SignOutDialog({ project: p }: { project: Projects }) {
  if (!p.losing) return null;
  const one = p.losing === 1;
  return (
    <Modal title="Sign out?" close={p.staySignedIn}>
      <p>
        {one ? "An unsaved draft is" : p.losing + " unsaved drafts are"} kept in
        this browser. Signing out deletes {one ? "it" : "them"}. To keep{" "}
        {one ? "it" : "them"}, recover {one ? "it" : "them"} from Projects
        first.
      </p>
      <div className="row dialog-actions">
        <button autoFocus onClick={p.staySignedIn}>
          Cancel
        </button>
        <button className="danger" onClick={p.signOutAnyway}>
          Delete and sign out
        </button>
      </div>
    </Modal>
  );
}
