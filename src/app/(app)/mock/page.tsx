import { MockLobby } from "./lobby";

export const metadata = { title: "Mock Interview · PrepPilot" };

/** /mock — pick a mode, start a mock, see recent ones. */
export default function MockLobbyPage() {
  return <MockLobby />;
}
