import Link from "next/link";
import { RoundSwitcher } from "@/components/marketing/round-switcher";
import "./landing.css";

/*
 * Landing. Narrative Workflow: how one round runs, stage by stage, with
 * the product view for each stage beside its pinned heading. Product
 * views are built in HTML inside data-slot="product" until real
 * screenshots replace them. Styles: ./landing.css (scoped to .hm).
 */
export default function LandingPage() {
  return (
    <div className="hm">
      <header className="container nav">
        <Link href="/" className="wordmark" aria-label="PrepPilot home">
          <span className="wordmark-mark" aria-hidden />
          PrepPilot
        </Link>
        <nav className="nav-links" aria-label="Main">
          <a href="#how" className="link link--wide">How it works</a>
          <a href="#questions" className="link link--wide">Questions</a>
          <Link href="/sign-in" className="link">Log in</Link>
          <Link href="/sign-up" className="btn btn--small">Get started</Link>
        </nav>
      </header>

      <main>
        {/* Hero: Counter. Three ways to start are the visual. */}
        <section className="container hero" aria-labelledby="hero-title">
          <div className="hero-text">
            <h1 id="hero-title">Rehearse the interview out loud</h1>
            <p className="lead">Spoken mock interviews on your resume, a company&rsquo;s rounds or code.</p>
            <div className="hero-actions">
              <Link href="/sign-up" className="btn">Get started</Link>
              <a href="#how" className="link">See how a round runs</a>
            </div>
          </div>

          <div className="starts">
            <p className="starts-caption">Three ways to start</p>
            <Link href="/sign-up" className="start">
              <span className="start-name">Resume interview</span>
              <span className="start-length num">15 min</span>
              <span className="start-line">Upload a PDF. Alex asks about the projects on it.</span>
            </Link>
            <Link href="/sign-up" className="start">
              <span className="start-name">Company rounds</span>
              <span className="start-length">per round</span>
              <span className="start-line">Name a company and level, then take any round it runs.</span>
            </Link>
            <Link href="/sign-up" className="start">
              <span className="start-name">Live coding</span>
              <span className="start-length num">30 min</span>
              <span className="start-line">A LeetCode problem from topics you have already solved.</span>
            </Link>
          </div>
        </section>

        {/* Stages */}
        <section id="how" className="container section" aria-labelledby="stages-title">
          <div className="head">
            <h2 id="stages-title">How a round runs</h2>
            <p className="lead">Four stages, from picking a round to reading the report.</p>
          </div>

          <ol className="stages">
            <li className="stage">
              <div className="stage-text">
                <h3>Pick a round</h3>
                <p>Upload a resume, or name a company, role and level. The rounds come from recent interview reports.</p>
              </div>
              <figure className="view" data-slot="stage-pick" data-kind="product" data-alt="A company page listing its interview rounds">
                <div className="view-top">
                  <span className="view-title">Amazon</span>
                  <span>Software Engineer, 0 to 2 years</span>
                </div>
                <ul className="rows">
                  <li>
                    <span>DSA<small>Online assessment and coding rounds</small></span>
                    <span className="dim">Start</span>
                  </li>
                  <li>
                    <span>Low-level design<small>Design an elevator controller</small></span>
                    <span className="dim">Start</span>
                  </li>
                  <li>
                    <span>Projects and fundamentals<small>Your projects, then the theory they ask</small></span>
                    <span className="accent">Continue</span>
                  </li>
                  <li>
                    <span>Behavioural<small>Leadership principles, one story each</small></span>
                    <span className="dim">Start</span>
                  </li>
                </ul>
              </figure>
            </li>

            <li className="stage">
              <div className="stage-text">
                <h3>Talk it through</h3>
                <p>Alex asks one question at a time and follows up on what you actually said.</p>
              </div>
              <figure className="view" data-slot="stage-talk" data-kind="product" data-alt="A live call transcript with timestamps">
                <div className="view-top">
                  <span className="view-title">Behavioural round</span>
                  <span className="num">11:48 left</span>
                </div>
                <ol className="transcript">
                  <li>
                    <time className="num">04:12</time>
                    <p><span className="speaker speaker--alex">Alex </span>Tell me about a time you disagreed with your manager on a technical call.</p>
                  </li>
                  <li>
                    <time className="num">04:20</time>
                    <p><span className="speaker">You </span>On our mobile-money launch, my manager wanted a fixed callback timeout. Partners settle late, so I proposed a reconciliation job instead.</p>
                  </li>
                  <li>
                    <time className="num">05:02</time>
                    <p><span className="speaker speaker--alex">Alex </span>What did you build yourself, and how did it end?</p>
                  </li>
                </ol>
              </figure>
            </li>

            <li className="stage">
              <div className="stage-text">
                <h3>Code it quietly</h3>
                <p>In coding rounds Alex goes silent while you write. Hold a key to ask something.</p>
              </div>
              <figure className="view" data-slot="stage-code" data-kind="product" data-alt="The coding room with a solution and a review note">
                <div className="view-top">
                  <span className="view-title">Longest Substring Without Repeating Characters</span>
                  <span>Python</span>
                </div>
                <pre className="code"><code><span className="code-kw">def</span> length_of_longest_substring(s):{"\n"}    seen = {"{}"}{"\n"}    start = best = 0{"\n"}    <span className="code-kw">for</span> i, ch <span className="code-kw">in</span> enumerate(s):{"\n"}        <span className="code-kw">if</span> seen.get(ch, -1) &gt;= start:{"\n"}            start = seen[ch] + 1{"\n"}        seen[ch] = i{"\n"}        best = max(best, i - start + 1){"\n"}    <span className="code-kw">return</span> best</code></pre>
                <p className="note">
                  <time>18:40</time>
                  <span>Submitted. Alex: walk me through it on the first example, then give me the space complexity.</span>
                </p>
              </figure>
            </li>

            <li className="stage">
              <div className="stage-text">
                <h3>Read the report</h3>
                <p>A score, four criteria and every question rated, with a stronger answer to compare.</p>
              </div>
              <figure className="view" data-slot="stage-report" data-kind="product" data-alt="A feedback report with a score and question ratings">
                <div className="view-top">
                  <span className="view-title">Report</span>
                  <span>Lean hire</span>
                </div>
                <div className="score">
                  <span className="score-figure">68</span>
                  <span className="dim">out of 100</span>
                </div>
                <ul className="bars">
                  {(
                    [
                      ["Communication", 6],
                      ["Technical depth", 6],
                      ["Problem solving", 7],
                      ["Ownership and impact", 7],
                    ] as const
                  ).map(([name, v]) => (
                    <li key={name}>
                      <div className="bar-row">
                        <span>{name}</span>
                        <span className="num">{v}/10</span>
                      </div>
                      <div className="bar">
                        <span style={{ width: `${v * 10}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
                <ul className="rows">
                  <li>
                    <span>How did you integrate the insurer APIs?</span>
                    <span className="rating rating--ok">ok</span>
                  </li>
                  <li>
                    <span>When would you pick PostgreSQL over MongoDB?</span>
                    <span className="rating rating--strong">strong</span>
                  </li>
                  <li>
                    <span>How do you keep payment callbacks reliable?</span>
                    <span className="rating rating--weak">weak</span>
                  </li>
                </ul>
              </figure>
            </li>
          </ol>
        </section>

        {/* Round types */}
        <section className="container section" aria-labelledby="rounds-title">
          <div className="head">
            <h2 id="rounds-title">Five rounds, scored differently</h2>
            <p className="lead">Each round has its own length and four criteria.</p>
          </div>
          <RoundSwitcher />
        </section>

        {/* Sources */}
        <section className="container section" aria-labelledby="sources-title">
          <div className="head">
            <h2 id="sources-title">Every question has a source</h2>
            <p className="lead">Company rounds use what candidates reported recently.</p>
          </div>
          <div className="table-wrap">
            <table>
              <caption className="table-caption">Example research for Amazon, Software Engineer, 0 to 2 years.</caption>
              <thead>
                <tr>
                  <th scope="col">Round</th>
                  <th scope="col">A question they ask</th>
                  <th scope="col">Reported on</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>DSA</td>
                  <td>Trapping Rain Water, asked in the last 30 days</td>
                  <td>LeetCode company list</td>
                </tr>
                <tr>
                  <td>Low-level design</td>
                  <td>Design an elevator controller</td>
                  <td>geeksforgeeks.org</td>
                </tr>
                <tr>
                  <td>Technical</td>
                  <td>What are hallucinations in large language models?</td>
                  <td>reddit.com</td>
                </tr>
                <tr>
                  <td>Behavioural</td>
                  <td>Tell me about a time you took ownership of a problem</td>
                  <td>coprep.ai</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Questions */}
        <section id="questions" className="container section--l" aria-labelledby="faq-title">
          <div className="faq">
            <h2 id="faq-title">Before your first round</h2>
            <dl>
              <dt>Do I need a microphone?</dt>
              <dd>Yes. Use headphones too, so Alex does not hear himself.</dd>
              <dt>Will Alex give me the answer?</dt>
              <dd>No. When you are stuck he gives one hint at a time, as a question.</dd>
              <dt>Which companies can I pick?</dt>
              <dd>Any. DSA questions come from LeetCode&rsquo;s company lists where the company is listed.</dd>
              <dt>Can I read the call afterwards?</dt>
              <dd>Yes. The transcript keeps its timestamps, and you can search, copy or download it.</dd>
            </dl>
          </div>
        </section>

        {/* Close */}
        <section className="band" aria-labelledby="close-title">
          <div className="container band-inner">
            <h2 id="close-title">Start at stage one</h2>
            <Link href="/sign-up" className="btn">Get started</Link>
          </div>
        </section>
      </main>

      <footer className="container footer">
        <p className="signoff">Say it out loud before it counts.</p>
        <div className="footer-meta">
          <span>PrepPilot, <time dateTime="2026-12">December 2026</time></span>
          <nav className="footer-links" aria-label="Footer">
            <Link href="/sign-in" className="link">Log in</Link>
            <Link href="/sign-up" className="link">Get started</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
