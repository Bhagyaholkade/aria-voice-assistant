import { useEffect, useRef, useState } from 'react';
import './About.css';

const GREETINGS = [
  { text: 'Hello', lang: 'English' },
  { text: 'नमस्ते', lang: 'Hindi' },
  { text: 'ನಮಸ್ಕಾರ', lang: 'Kannada' },
  { text: 'नमस्कार', lang: 'Marathi' },
  { text: 'નમસ્તે', lang: 'Gujarati' },
  { text: 'வணக்கம்', lang: 'Tamil' },
];

const ORBIT = ['अ', 'ಅ', 'અ', 'அ', 'A', 'ळ'];

const STEPS = [
  { icon: 'mic', title: 'You speak', text: 'Tap the mic and talk, or just type.' },
  { icon: 'wave', title: 'Speech to text', text: 'A speech model made for Indian languages writes down what you said.' },
  { icon: 'globe', title: 'Language detected', text: 'Aria knows which language you used. No menus.' },
  { icon: 'spark', title: 'Aria thinks', text: 'Writes a reply, remembers the chat, checks live weather.' },
  { icon: 'speaker', title: 'Text to speech', text: 'A warm female voice reads it in your language.' },
  { icon: 'ear', title: 'You hear it', text: 'Starts speaking from the first sentence, about a second later.' },
];

const DEMO = [
  { who: 'you', lang: 'ಕನ್ನಡ', text: 'ನಾಳೆ ಮೈಸೂರಿನಲ್ಲಿ ಮಳೆ ಬರುತ್ತಾ?' },
  { who: 'aria', lang: 'ಕನ್ನಡ', text: 'ನಾಳೆ ಮೈಸೂರಿನಲ್ಲಿ ಮಳೆ ಬರುವ ಸಾಧ್ಯತೆ ಕಡಿಮೆ. ತಾಪಮಾನ ಸುಮಾರು 28 ಡಿಗ್ರಿ ಇರುತ್ತದೆ.' },
  { who: 'you', lang: 'English', text: 'Nice! Then suggest a plan for the evening.' },
  { who: 'aria', lang: 'English', text: 'Since it will be dry, a walk around Mysuru Palace when the lights come on would be lovely.' },
  { who: 'you', lang: 'हिन्दी', text: 'और खाने के लिए?' },
  { who: 'aria', lang: 'हिन्दी', text: 'शाम को मैसूर पाक ज़रूर चखिए, और साथ में गरमा-गरम मसाला दोसा भी!' },
];

const REASONS = [
  { title: 'Your language, first', text: 'Most assistants are built for English. Aria is built for Indian languages, and understands mixed Hinglish too.', wide: true },
  { title: 'Hands-free', text: 'Speak instead of typing. Interrupt any time.' },
  { title: 'Never forgets mid-chat', text: 'Switch languages and Aria still knows what you were talking about.' },
  { title: 'Explains like a tutor', text: 'Friendly, clear answers. Coding questions get real code on screen, explained out loud.', wide: true },
  { title: 'Live answers', text: 'Ask about the weather in any city and Aria looks it up instead of guessing.', wide: true },
  { title: 'Private by design', text: 'API keys stay on the server, never in your browser.' },
];

const AUDIENCE = [
  { title: 'Students', text: 'Learn any topic in your mother tongue.' },
  { title: 'Speakers, not typists', text: 'Ask out loud, no keyboard needed.' },
  { title: 'Families', text: 'Everyone can use the language they prefer.' },
  { title: 'Everyday questions', text: 'Weather, plans, facts and stories.' },
];

const ICON_PATHS = {
  mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v4" /></>,
  wave: <path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 11v2M21 12h0" />,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  spark: <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />,
  speaker: <><path d="M11 5 6 9H3v6h3l5 4V5Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></>,
  ear: <path d="M6 9a6 6 0 1 1 12 0c0 3-2 4-3 5.5S14 18 12 20a3 3 0 0 1-4-1M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-1.5 2-1.5 3" />,
};

function StepIcon({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name]}
    </svg>
  );
}

// Lets a card's glow follow the mouse.
function spotlight(event) {
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--x', `${event.clientX - box.left}px`);
  event.currentTarget.style.setProperty('--y', `${event.clientY - box.top}px`);
}

export default function About({ onClose, onStart }) {
  const [greeting, setGreeting] = useState(0);
  const pageRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setGreeting((i) => (i + 1) % GREETINGS.length), 2200);
    return () => clearInterval(timer);
  }, []);

  // Fade sections in as they scroll into view.
  useEffect(() => {
    const page = pageRef.current;
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }),
      { root: page, threshold: 0.15 },
    );
    page.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const current = GREETINGS[greeting];

  return (
    <div className="about" role="dialog" aria-label="About Aria" ref={pageRef}>
      <div className="about-bg" aria-hidden="true">
        <span className="aurora a1" />
        <span className="aurora a2" />
        <span className="aurora a3" />
        <span className="about-grid-lines" />
      </div>

      <button className="about-close" onClick={onClose} title="Close">
        ✕
      </button>

      <div className="about-inner">
        {/* Hero */}
        <header className="about-hero">
          <div className="hero-copy">
            <span className="about-kicker">
              <span className="live-dot" /> Multilingual voice AI
            </span>
            <h1>
              <span className="hero-greeting" key={greeting}>
                {current.text}
              </span>
              <span className="hero-line">Aria speaks your language.</span>
            </h1>
            <p className="hero-sub">
              Talk in English, Hindi, Kannada, Marathi, Gujarati or Tamil. Aria understands you,
              thinks, and answers out loud in the same language, like a friendly tutor who is always
              there.
            </p>
            <div className="about-actions">
              <button className="about-cta" onClick={onStart}>
                <span className="cta-mic">
                  <StepIcon name="mic" />
                </span>
                Start talking
              </button>
              <button className="about-ghost" onClick={onClose}>
                Back to chat
              </button>
            </div>
            <dl className="hero-stats">
              <div>
                <dt>6</dt>
                <dd>languages</dd>
              </div>
              <div>
                <dt>~1s</dt>
                <dd>to the first word</dd>
              </div>
              <div>
                <dt>0</dt>
                <dd>menus to pick a language</dd>
              </div>
            </dl>
          </div>

          <div className="hero-visual" aria-hidden="true">
            <div className="orbit">
              {ORBIT.map((glyph, i) => (
                <span key={glyph} className="orbit-glyph" style={{ '--i': i, '--n': ORBIT.length }}>
                  {glyph}
                </span>
              ))}
            </div>
            <div className="orb orb-speaking">
              <span className="halo" />
              <span className="wave w1" />
              <span className="wave w2" />
              <span className="wave w3" />
              <div className="blob" />
              <div className="core">
                <div className="eq">
                  {Array.from({ length: 7 }, (_, i) => (
                    <span key={i} style={{ '--i': i }} />
                  ))}
                </div>
              </div>
            </div>
            <div className="hero-bubble" key={`b${greeting}`}>
              <small>Detected · {current.lang}</small>
              {current.text}!
            </div>
          </div>
        </header>

        {/* Greeting marquee */}
        <div className="marquee" aria-hidden="true">
          <div className="marquee-track">
            {[...GREETINGS, ...GREETINGS, ...GREETINGS, ...GREETINGS].map((g, i) => (
              <span key={i}>
                {g.text}
                <i>✦</i>
              </span>
            ))}
          </div>
        </div>

        {/* Purpose */}
        <section className="about-section reveal">
          <span className="section-tag">Why this exists</span>
          <p className="statement">
            Millions of people think, dream and ask questions in <em>their own language</em>. Aria
            lets them talk to AI <em>the way they talk to people</em>: out loud, naturally, with no
            English and no typing required.
          </p>
        </section>

        {/* Pipeline */}
        <section className="about-section reveal">
          <span className="section-tag">How it works</span>
          <h2>From your voice to Aria's, in six steps</h2>
          <div className="flow-wrap">
          <span className="flow-line" aria-hidden="true">
            <span className="flow-pulse" />
          </span>
          <ol className="flow">
            {STEPS.map((step, i) => (
              <li key={step.title} style={{ '--d': `${i * 90}ms` }}>
                <span className="flow-node">
                  <StepIcon name={step.icon} />
                </span>
                <span className="flow-num">0{i + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
          </div>
        </section>

        {/* Demo */}
        <section className="about-section demo reveal">
          <div className="demo-copy">
            <span className="section-tag">See it in action</span>
            <h2>One conversation. Three languages. Zero confusion.</h2>
            <p>
              Ask in Kannada, follow up in English, finish in Hindi. Aria switches with you and
              still remembers you were talking about Mysuru.
            </p>
            <div className="lang-chips">
              {GREETINGS.map((g) => (
                <span key={g.lang}>{g.lang}</span>
              ))}
            </div>
          </div>
          <div className="demo-window">
            <div className="demo-bar">
              <span />
              <span />
              <span />
              <b>Example conversation</b>
            </div>
            <div className="demo-chat">
              {DEMO.map((line, i) => (
                <div key={i} className={`demo-line ${line.who}`} style={{ '--d': `${i * 160}ms` }}>
                  <small>
                    {line.who === 'you' ? 'You' : 'Aria'} · {line.lang}
                  </small>
                  <p>{line.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Reasons */}
        <section className="about-section reveal">
          <span className="section-tag">Why use Aria</span>
          <h2>Built for how India actually talks</h2>
          <div className="bento">
            {REASONS.map((reason, i) => (
              <article
                key={reason.title}
                className={`bento-card ${reason.wide ? 'wide' : ''}`}
                onMouseMove={spotlight}
                style={{ '--d': `${i * 70}ms` }}
              >
                <span className="bento-index">0{i + 1}</span>
                <h3>{reason.title}</h3>
                <p>{reason.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Audience */}
        <section className="about-section reveal">
          <span className="section-tag">Who it's for</span>
          <h2>For everyone who'd rather just talk</h2>
          <div className="audience">
            {AUDIENCE.map((item) => (
              <div key={item.title} className="audience-item">
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Final call to action */}
        <section className="finale reveal">
          <div className="finale-glow" aria-hidden="true" />
          <h2>Say hello in any language.</h2>
          <p>Tap the mic once. Aria listens, answers, and listens again. Tap Interrupt to cut in.</p>
          <button className="about-cta" onClick={onStart}>
            <span className="cta-mic">
              <StepIcon name="mic" />
            </span>
            Start talking
          </button>
        </section>

        <footer className="made-by">
          Made with <span className="heart">♥</span> by <strong>Bhagya</strong>
        </footer>
      </div>
    </div>
  );
}
