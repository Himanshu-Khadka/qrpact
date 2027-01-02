"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Expand,
  RefreshCw,
  QrCode,
  Menu,
  X,
} from "lucide-react";
import { ContentFields, KindPicker } from "./content";
import { Agreement, VisitorNotice } from "./consent";
import { History } from "./history";
import {
  editable,
  encode,
  summaries,
  type Fields,
  type Kind,
} from "../lib/content";
import { Design, DownloadBar, QR, Modal } from "./ui";
import { How, Pricing, Trust } from "./info";
import { Dashboard, Stats } from "./dashboard";
import { download, type Format } from "../lib/qr";
import {
  colors,
  normalize,
  darkEnough,
  linkFor,
  type Scan,
  type State,
  type Code,
  type WifiDetails,
} from "../lib/shared";
type Dialog =
  | "account"
  | "signin"
  | "verify"
  | "checkout"
  | "preview"
  | "download"
  | "stats"
  | "history"
  | "edit"
  | "domain"
  | "report"
  | "reported"
  | "policies";
type DNS = {
  proof?: string;
  record?: string;
  cname: string;
  active: boolean;
  demo?: boolean;
};
import { api, signOut } from "../lib/api";
import { Footer } from "./footer";
import { AccountPanel, Operations } from "./operations";
import site from "../site.json";
import { AccountControl, useAuthConfig } from "./auth";
export default function Home() {
  const config = useAuthConfig();
  const [sessionReady, setSessionReady] = useState(false);
  const ready = useCallback(() => setSessionReady(true), []);
  const authReady = !!config && (!config.publishableKey || sessionReady);
  const [state, setState] = useState<State>({
    account: null,
    codes: [],
    demo: false,
  });
  const [view, setView] = useState("generator");
  const [mobile, setMobile] = useState(false);
  const [kind, setKind] = useState<Kind>("link"),
    [inputs, setInputs] = useState<Partial<Record<Kind, Fields>>>({}),
    [dynamic, setDynamic] = useState(false),
    [custom, setCustom] = useState(true);
  const [color, setColor] = useState(colors[0]),
    [logo, setLogo] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [email, setEmail] = useState(""),
    [otp, setOtp] = useState(""),
    [sample, setSample] = useState("");
  const [plan, setPlan] = useState(0),
    [current, setCurrent] = useState<Code>(),
    [edit, setEdit] = useState(""),
    [network, setNetwork] = useState<Fields>({}),
    [scans, setScans] = useState<Scan[]>([]);
  const [host, setHost] = useState(""),
    [dns, setDns] = useState<DNS>();
  const [link, setLink] = useState(""),
    [reason, setReason] = useState("");
  const [name, setName] = useState(""),
    [folder, setFolder] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [draft, setDraft] = useState({
    name: "",
    folder: "",
    color: colors[0],
    logo: "",
  });
  const [pending, setPending] = useState(false),
    [later, setLater] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const account = state.account;
  const full =
    account && account.plan > 0 && state.codes.length >= account.plan;
  const fields = inputs[kind] || {};
  let content = "",
    problem = "";
  try {
    content = encode(kind, fields);
  } catch (e) {
    problem = (e as Error).message;
  }
  // Only codes that can be edited later are kept through sign-in and checkout.
  const started = kind === "link" ? !!fields.url : dynamic && !problem;
  const unfinished = () =>
    JSON.stringify({ kind, fields, color, logo, name, folder, dynamic });
  const setTarget = (url: string) => {
    setKind("link");
    setInputs({ link: { url } });
  };
  function chooseMode(next: boolean) {
    setDynamic(next);
    setError("");
    if (next) setKind((k) => (editable.includes(k) ? k : "link"));
  }
  const example = dynamic
    ? "https://example.com/r/sample"
    : content || "https://example.com/";
  async function refresh() {
    const data = await api<State>("state");
    setState(data);
    return data;
  }
  useEffect(() => {
    const sync = () => {
      const hash = location.hash.slice(1);
      if (hash === "report") {
        modal("report");
        history.replaceState(null, "", "/");
      }
      if (hash === "static") {
        chooseMode(false);
        window.scrollTo(0, 0);
      }
      if (hash === "generator" || hash === "ops") window.scrollTo(0, 0);
      setView(hash || "generator");
      setMobile(false);
      setError("");
      if (["pricing", "how"].includes(hash))
        requestAnimationFrame(() =>
          document.getElementById(hash)?.scrollIntoView(),
        );
      if (hash === "dynamic") {
        chooseMode(true);
        window.scrollTo(0, 0);
      }
      if (hash === "dashboard") {
        window.scrollTo(0, 0);
        if (authReady && !initial) refresh().catch((e) => setError(e.message));
      }
    };
    let initial = true;
    sync();
    initial = false;
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [authReady]);
  useEffect(() => {
    if (!authReady) return;
    const params = new URLSearchParams(location.search);
    const paid = params.has("paid");
    let tries = 0,
      timer: ReturnType<typeof setTimeout>,
      alive = true;
    if (paid) {
      history.replaceState(null, "", "/#dashboard");
      setView("dashboard");
      setPending(true);
    }
    async function init() {
      try {
        const data = await refresh();
        if (!alive) return;
        if (params.has("signed-in") && data.account) {
          const wanted = Number(sessionStorage.getItem("authPlan"));
          sessionStorage.removeItem("authPlan");
          const resume = sessionStorage.getItem("authDraft") === "yes";
          sessionStorage.removeItem("authDraft");
          const nextView = resume ? "dynamic" : "dashboard";
          history.replaceState(null, "", "/#" + nextView);
          setView(nextView);
          if (resume) setDynamic(true);
          if ((wanted === 10 || wanted === 100) && wanted > data.account.plan) {
            setPlan(wanted);
            modal("checkout");
          }
        }
        if (paid) {
          const wanted = Number(localStorage.getItem("plan")) || 10;
          if ((data.account?.plan || 0) >= wanted) {
            setPending(false);
            localStorage.removeItem("plan");
            if (sessionStorage.getItem("resume") === "yes") {
              sessionStorage.removeItem("resume");
              location.hash = "dynamic";
            }
          } else if (tries++ < 12) timer = setTimeout(init, 2500);
        }
      } catch (e) {
        setError((e as Error).message);
      }
    }
    init();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [authReady]);
  // Ask once per policy version. Checkout records the same agreement.
  const agreed = account?.accepted === site.policyDate;
  useEffect(() => {
    if (account && !agreed && !later && !dialog) modal("policies");
  }, [account, agreed, later, dialog]);
  function modal(d: Dialog | null) {
    setError("");
    setDialog(d);
    if (d === "checkout" || d === "policies") setAccepted(false);
  }
  function close() {
    if (!busy) {
      if (dialog === "policies") setLater(true);
      modal(null);
      setPlan(0);
    }
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function startAuth(wanted: number) {
    if (config?.demo) {
      modal("signin");
      return;
    }
    sessionStorage.setItem("authPlan", String(wanted));
    sessionStorage.setItem("authDraft", started && dynamic ? "yes" : "no");
    if (started) sessionStorage.setItem("draft", unfinished());
    location.assign("/sign-in/");
  }
  function signin() {
    setPlan(0);
    startAuth(0);
  }
  function buy(n: number) {
    setPlan(n);
    if (account) modal("checkout");
    else startAuth(n);
  }
  function verify() {
    run(async () => {
      await api("verify", { email, otp });
      const data = await refresh();
      if (plan && plan > (data.account?.plan || 0)) modal("checkout");
      else {
        modal(null);
        if (!dynamic || !started) location.hash = "dashboard";
      }
    });
  }
  function pay() {
    run(async () => {
      const data = await api<{ url?: string }>("checkout", {
        plan,
        accept: accepted ? site.policyDate : null,
      });
      if (data.url) {
        localStorage.setItem("plan", String(plan));
        if (started) sessionStorage.setItem("resume", "yes");
        sessionStorage.setItem("draft", unfinished());
        location.assign(data.url);
        return;
      }
      await refresh();
      modal(null);
      location.hash = started ? "dynamic" : "dashboard";
    });
  }
  useEffect(() => {
    const draft = sessionStorage.getItem("draft");
    if (draft) {
      const d = JSON.parse(draft);
      setKind(d.kind || "link");
      setInputs({ [d.kind || "link"]: d.fields || {} });
      setName(d.name || "");
      setFolder(d.folder || "");
      setColor(d.color);
      setLogo(d.logo);
      setDynamic(!!d.dynamic);
      sessionStorage.removeItem("draft");
    }
  }, []);
  function select(
    code: Code,
    action: "stats" | "history" | "edit" | "download" | "duplicate" | "archive",
  ) {
    if (action === "duplicate") {
      if (code.wifi)
        run(async () => {
          const wifi = await api<WifiDetails>("wifi", { id: code.id });
          setKind("wifi");
          setInputs({ wifi });
        });
      else setTarget(code.target);
      setColor(code.color);
      setLogo(code.logo);
      setName(((code.name || "Code") + " copy").slice(0, 80));
      setFolder(code.folder || "");
      setCustom(code.origin === "https://" + account?.domain);
      setDynamic(true);
      location.hash = "dynamic";
      return;
    }
    if (action === "archive") {
      run(async () => {
        await api("archive", { id: code.id, archived: !code.archived });
        await refresh();
      });
      return;
    }
    setDraft({
      name: code.name || "",
      folder: code.folder || "",
      color: code.color,
      logo: code.logo,
    });
    setCurrent(code);
    setEdit(code.target);
    setNetwork({});
    if (action === "stats")
      run(async () => {
        setScans(await api<Scan[]>("stats", { id: code.id }));
        await refresh();
        modal("stats");
      });
    else if (action === "edit" && code.wifi)
      run(async () => {
        // If the details can't be read, the owner can still enter new ones.
        setNetwork(
          await api<WifiDetails>("wifi", { id: code.id }).catch(() => ({})),
        );
        modal("edit");
      });
    else modal(action);
  }
  function generate(f: Format) {
    if (dynamic && !account?.plan && state.sales === 0) {
      setError(
        "Editable plans are not on sale yet. You can still create free static codes.",
      );
      return;
    }
    if (dynamic && (!account?.plan || full) && account?.plan !== 100) {
      location.hash = "pricing";
      return;
    }
    if (problem) {
      setError(problem);
      field.current?.focus();
      return;
    }
    if (!darkEnough(color)) {
      setError("Choose a darker color before downloading.");
      return;
    }
    run(async () => {
      if (!dynamic && kind === "link") {
        const data = await api<{ target: string }>("static", {
          target: content,
        });
        await download(data.target, color, logo, f);
      } else if (!dynamic) {
        // A contact's website is the only other link, so it gets the same check.
        if (kind === "contact" && fields.website?.trim())
          await api("static", { target: fields.website });
        await download(content, color, logo, f, kind);
      } else if (!account?.plan || full) {
        if (full && account?.plan === 100)
          throw Error(
            "All 100 codes are in use. Edit an existing code in My codes.",
          );
        location.hash = "pricing";
      } else if (!agreed) {
        modal("policies");
      } else {
        const { id } = await api<{ id: string }>("create", {
          ...(kind === "wifi" ? { kind, wifi: fields } : { target: content }),
          name: name || (kind === "wifi" ? fields.ssid.slice(0, 80) : ""),
          folder,
          color,
          logo,
          custom: !!(account.verified && custom),
        });
        const data = await refresh();
        const code = data.codes.find((c) => c.id === id)!;
        setTarget("");
        setName("");
        setFolder("");
        location.hash = "dashboard";
        select(code, "download");
      }
    });
  }
  const recorded = (
    <>
      We record each change with the time and your account, and keep your email,
      IP address and browser encrypted for a year to settle disputes.{" "}
      <a href="/privacy/" target="_blank">
        Privacy policy
      </a>
    </>
  );
  const errorBox = error && (
    <div role="alert" className="error">
      {error}
    </div>
  );
  const dashboard = view === "dashboard" || view === "ops";
  const folders = [
    ...new Set(state.codes.map((c) => c.folder).filter(Boolean)),
  ];
  const upgrade = account?.plan === 10 && plan === 100;
  const active = dashboard
    ? "dashboard"
    : ["how", "pricing"].includes(view)
      ? view
      : "generator";
  const designer = (
    <>
      <div className="intro">
        <h1>
          QR codes that{" "}
          <em>
            last.
            <svg viewBox="0 0 144 18" preserveAspectRatio="none" aria-hidden>
              <path
                d="M4 14Q57 1 139 7Q88 6 26 16"
                strokeWidth="5"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </em>
        </h1>
        <p>
          Free codes for links, Wi-Fi, contacts and more. Pay once to change a
          link after printing.
        </p>
      </div>
      <div className="builder">
        <section className="controls boxed" aria-label="QR code settings">
          <div className="tabs">
            {["Static QR", "Dynamic QR"].map((name, i) => (
              <button
                key={name}
                aria-pressed={dynamic === !!i}
                onClick={() => chooseMode(!!i)}
              >
                {i ? <RefreshCw /> : <QrCode />}
                {name}
                {!i && <span>Free</span>}
              </button>
            ))}
          </div>
          <KindPicker
            kind={kind}
            dynamic={dynamic}
            pick={(k) => {
              setKind(k);
              setError("");
            }}
          />
          <ContentFields
            kind={kind}
            dynamic={dynamic}
            fields={fields}
            field={field}
            set={(name, value) => {
              setInputs({ ...inputs, [kind]: { ...fields, [name]: value } });
              setError("");
            }}
            submit={() => generate("PNG")}
          />
          {dynamic && !!account?.plan && (
            <div className="pair">
              <label>
                Code name{" "}
                <input
                  placeholder="Lunch menu"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Folder{" "}
                <input
                  placeholder="Restaurant"
                  list="folders"
                  maxLength={48}
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                />
              </label>
            </div>
          )}
          {dynamic && !!account?.verified && (
            <label className="useDomain">
              <input
                type="checkbox"
                checked={custom}
                onChange={(e) => setCustom(e.target.checked)}
              />{" "}
              Use {account.domain}
            </label>
          )}
          {dynamic && account?.plan === 100 && !account.verified && (
            <button
              className="textBtn"
              onClick={() => {
                setHost(account.domain || "");
                setDns(undefined);
                modal("domain");
              }}
            >
              Connect a subdomain before printing <ArrowUpRight size={16} />
            </button>
          )}
          <Design {...{ color, setColor, logo, setLogo, onError: setError }} />
        </section>
        <section className="preview boxed" aria-label="QR preview">
          <div className="row">
            <span className="live">
              <i />
              {dynamic ? "Design preview" : "Live preview"}
            </span>
            <button
              className="square expand"
              aria-label="Expand preview"
              onClick={() => modal("preview")}
            >
              <Expand size={19} />
            </button>
          </div>
          <div className="tile">
            <QR
              url={example}
              color={color}
              logo={logo}
              label={kind === "link" ? example : summaries[kind]}
            />
          </div>
          {dynamic && (
            <small>
              {!account?.plan
                ? state.sales === 0
                  ? "Editable plans coming soon"
                  : "From $19 once · 10 editable codes"
                : state.codes.length + " of " + account.plan + " codes used"}
            </small>
          )}
          {dynamic && !!account?.plan && <small>{recorded}</small>}
          {!dynamic && kind === "link" && state.domainScreening && (
            <small className="screeningNote">
              Cloudflare checks the domain only. Test the full link before
              printing.
            </small>
          )}
          <DownloadBar
            busy={busy}
            action={generate}
            showFormat={!dynamic}
            label={
              !dynamic
                ? "Download QR code"
                : full
                  ? "Code limit reached"
                  : account?.plan
                    ? "Create editable QR"
                    : "See plans"
            }
          />
        </section>
      </div>
      {!dialog && errorBox}
      <Trust />
    </>
  );
  const titles = {
    account: "Your account",
    signin: "Sign in",
    verify: "Check your email",
    checkout: plan === 10 ? "Starter plan" : "Pro plan",
    policies: "Terms and privacy",
    report: "Report a link",
    reported: "Report received",
    preview: "QR preview",
    download: "Your editable QR",
    stats: "Scan counts",
    history: "Link history",
    edit: "Edit code",
    domain: "Custom subdomain",
  };
  return (
    <>
      <datalist id="folders">
        {folders.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
      <header id="generator">
        <div className="navInner">
          <a className="brand" href="#generator">
            <img src="/icon.svg" alt="" />
            QRpact
          </a>
          <nav className={mobile ? "open" : ""}>
            {[
              ["generator", "Generator"],
              ["how", "How it works"],
              ["pricing", "Pricing"],
            ].map(([hash, label]) => (
              <a
                key={hash}
                href={"#" + hash}
                className={active === hash ? "active" : ""}
                onClick={() => setMobile(false)}
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="navEnd">
            {config?.publishableKey && (
              <AccountControl pk={config.publishableKey} ready={ready} />
            )}
            {account ? (
              <a className="btn sign" href="#dashboard">
                My codes <ArrowUpRight />
              </a>
            ) : (
              <button className="btn sign" onClick={signin}>
                Sign in <ArrowUpRight />
              </button>
            )}
            <button
              className="mobile"
              aria-label="Toggle navigation"
              onClick={() => setMobile(!mobile)}
            >
              {mobile ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        {dashboard ? (
          <>
            {pending && (
              <p className="note">
                Waiting for payment confirmation. Refresh if your plan hasn’t
                updated yet.
              </p>
            )}
            {account ? (
              view === "ops" && state.admin ? (
                <Operations demo={state.demo} />
              ) : (
                <Dashboard
                  account={() => modal("account")}
                  state={state}
                  select={select}
                  buy={buy}
                  domain={() => {
                    setHost(account.domain || "");
                    setDns(undefined);
                    modal("domain");
                  }}
                  logout={() =>
                    run(async () => {
                      if (!state.demo) {
                        await signOut();
                        return;
                      }
                      await api("logout", {});
                      await refresh();
                      setTarget("");
                      setLogo("");
                      setName("");
                      setFolder("");
                      setEmail("");
                      setOtp("");
                      setSample("");
                      setCurrent(undefined);
                      setPending(false);
                      setDynamic(false);
                      location.hash = "generator";
                    })
                  }
                />
              )
            ) : (
              <div className="empty">
                <h2>Sign in to view your codes</h2>
                <button className="btn dark" onClick={signin}>
                  Sign in
                </button>
              </div>
            )}
            {!dialog && errorBox}
          </>
        ) : (
          designer
        )}
        {!dashboard && (
          <>
            <How />
            <Pricing
              buy={buy}
              busy={busy}
              plan={account?.plan}
              sales={state.sales || 0}
            />
          </>
        )}
      </main>
      <Footer report={() => modal("report")} />
      {!account && !dialog && <VisitorNotice />}
      {dialog && (
        <Modal title={titles[dialog]} close={close}>
          {dialog === "account" && (
            <AccountPanel
              state={state}
              logoutAll={() =>
                run(async () => {
                  await api("logoutall", {});
                  if (!state.demo) await signOut().catch(() => {});
                  location.replace("/");
                })
              }
            />
          )}
          {config?.demo && dialog === "signin" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  const data = await api<{ otp?: string }>("otp", { email });
                  setSample(data.otp || "");
                  setOtp("");
                  modal("verify");
                });
              }}
            >
              <p>
                Enter your email to sign in or create an account. We’ll send a
                six-digit code.
              </p>
              <label>
                Email address
                <input
                  required
                  type="email"
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {state.demo && (
                <small>
                  Local demo · A test code will appear here. Use a sample email.
                </small>
              )}
              <small>
                By continuing, you agree to the{" "}
                <a href="/terms/" target="_blank" rel="noreferrer">
                  terms
                </a>{" "}
                and acknowledge the{" "}
                <a href="/privacy/" target="_blank" rel="noreferrer">
                  privacy policy
                </a>
                .
              </small>
              <button disabled={busy} className="btn dark">
                Continue <ArrowRight />
              </button>
            </form>
          )}
          {config?.demo && dialog === "verify" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                verify();
              }}
            >
              <p>
                Enter the sign-in code for {email}. It expires in 10 minutes.
              </p>
              {sample && (
                <button
                  type="button"
                  className="btn lime"
                  onClick={() => setOtp(sample)}
                >
                  Use demo code {sample}
                </button>
              )}
              <label>
                Verification code
                <input
                  autoComplete="one-time-code"
                  required
                  pattern="[0-9]{6}"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                />
              </label>
              <button disabled={busy} className="btn dark">
                Verify and sign in
              </button>
              <button type="button" onClick={() => modal("signin")}>
                Change email or resend
              </button>
            </form>
          )}
          {dialog === "checkout" && (
            <>
              <p>
                {plan} editable codes, scan analytics and CSV export
                {plan === 100 ? ", plus a custom subdomain" : ""}.
              </p>
              <h3>US${upgrade ? 30 : plan === 10 ? 19 : 49} once</h3>
              <small>
                {upgrade
                  ? "Your Starter payment is credited. You’ll have 100 total codes. "
                  : ""}
                No renewals. Taxes may apply. Editable links depend on the
                service. Connect a Pro subdomain before printing for
                portability.
              </small>
              <label className="accept">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                <span>
                  I agree to the{" "}
                  <a href="/terms/" target="_blank">
                    terms
                  </a>
                  ,{" "}
                  <a href="/lifetime/" target="_blank">
                    lifetime policy
                  </a>{" "}
                  and{" "}
                  <a href="/refunds/" target="_blank">
                    refund policy
                  </a>
                  , have read the{" "}
                  <a href="/privacy/" target="_blank">
                    privacy policy
                  </a>{" "}
                  and request access after payment.
                </span>
              </label>
              {state.demo ? (
                <p className="note">
                  Local demo · This simulates a purchase without charging you.
                </p>
              ) : (
                <p>Complete your one-time payment on Stripe’s secure page.</p>
              )}
              <button
                className="btn dark"
                disabled={busy || !accepted}
                onClick={pay}
              >
                {state.demo ? "Simulate purchase" : "Continue to checkout"}
                <ArrowRight />
              </button>
            </>
          )}
          {dialog === "preview" && (
            <>
              <QR
                url={example}
                color={color}
                logo={logo}
                label={kind === "link" ? example : summaries[kind]}
              />
              <p>
                {problem
                  ? "Example code. Fill in the details to update the preview."
                  : dynamic
                    ? "Design sample only. Create your editable code before printing."
                    : kind === "link"
                      ? content
                      : summaries[kind]}
              </p>
            </>
          )}
          {dialog === "download" && current && (
            <>
              <QR
                url={linkFor(current)}
                color={current.color}
                logo={current.logo}
              />
              <small>{linkFor(current)}</small>
              <p className="fine">
                Scan a test print before ordering in bulk. Keep your CSV backup
                current after edits.
              </p>
              <DownloadBar
                busy={busy}
                action={(f) =>
                  run(() =>
                    download(linkFor(current), current.color, current.logo, f),
                  )
                }
              />
            </>
          )}
          {dialog === "policies" && (
            <Agreement
              accepted={accepted}
              setAccepted={setAccepted}
              busy={busy}
              agree={() =>
                run(async () => {
                  await api("accept", { accept: site.policyDate });
                  await refresh();
                  modal(null);
                })
              }
            />
          )}
          {dialog === "stats" && <Stats scans={scans} />}
          {dialog === "history" && current && <History code={current} />}
          {dialog === "edit" && current && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!agreed) return modal("policies");
                run(async () => {
                  await api("edit", {
                    id: current.id,
                    ...(current.wifi ? { wifi: network } : { target: edit }),
                    ...draft,
                  });
                  await refresh();
                  modal(null);
                });
              }}
            >
              <p>
                The printed code stays the same. Scans will{" "}
                {current.wifi
                  ? "show the updated details."
                  : "go to the updated address."}
              </p>
              {current.wifi ? (
                <ContentFields
                  kind="wifi"
                  dynamic
                  fields={network}
                  field={field}
                  set={(name, value) =>
                    setNetwork({ ...network, [name]: value })
                  }
                  submit={() => {}}
                />
              ) : (
                <label>
                  Destination URL
                  <input
                    required
                    value={edit}
                    onChange={(e) => setEdit(e.target.value)}
                  />
                </label>
              )}
              <div className="pair">
                <label>
                  Code name
                  <input
                    maxLength={80}
                    value={draft.name}
                    onChange={(e) =>
                      setDraft({ ...draft, name: e.target.value })
                    }
                  />
                </label>
                <label>
                  Folder
                  <input
                    maxLength={48}
                    list="folders"
                    value={draft.folder}
                    onChange={(e) =>
                      setDraft({ ...draft, folder: e.target.value })
                    }
                  />
                </label>
              </div>
              <details className="designEdit">
                <summary>Colors and logo</summary>
                <QR
                  url={linkFor(current)}
                  color={draft.color}
                  logo={draft.logo}
                />
                <Design
                  color={draft.color}
                  logo={draft.logo}
                  setColor={(color) => setDraft({ ...draft, color })}
                  setLogo={(logo) => setDraft({ ...draft, logo })}
                  onError={setError}
                />
                <small>Design changes apply to future downloads.</small>
              </details>
              <small>{recorded}</small>
              <button className="btn dark" disabled={busy}>
                Save changes
              </button>
            </form>
          )}
          {dialog === "domain" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  const result = await api<DNS>("domain", { host });
                  setDns(result);
                  await refresh();
                });
              }}
            >
              <p>
                Use a subdomain you control for future codes. Once connected,
                it’s fixed so your printed links stay intact.
              </p>
              <label>
                Subdomain
                <input
                  required
                  disabled={!!account?.verified}
                  placeholder="qr.yourshop.com"
                  value={host}
                  onChange={(e) => {
                    setHost(e.target.value);
                    setDns(undefined);
                  }}
                />
              </label>
              {dns && !dns.active && (
                <>
                  {dns.demo && (
                    <p className="note">
                      Demo only. Live DNS verification is unavailable. Don’t
                      change your DNS.
                    </p>
                  )}
                  {dns.proof && (
                    <p>
                      Add a TXT record at <b>{dns.record}</b> with value{" "}
                      <code>{dns.proof}</code>.
                    </p>
                  )}
                  {!dns.demo && (
                    <p>
                      Point the CNAME for <b>{host}</b> to <b>{dns.cname}</b>.
                      Recheck after DNS and TLS activation.
                    </p>
                  )}
                </>
              )}
              {account?.verified ? (
                <p>
                  Connected. Select this subdomain when making new dynamic
                  codes.
                </p>
              ) : (
                <button disabled={busy} className="btn dark">
                  {dns ? "Check again" : "Get DNS instructions"}
                </button>
              )}
            </form>
          )}
          {dialog === "report" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  await api("report", { link, reason });
                  setLink("");
                  setReason("");
                  modal("reported");
                });
              }}
            >
              <label>
                Suspicious URL
                <input
                  required
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://…"
                />
              </label>
              <label>
                What happened?
                <textarea
                  required
                  maxLength={500}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button disabled={busy} className="btn dark">
                Submit report
              </button>
            </form>
          )}
          {dialog === "reported" && (
            <p>
              Thanks for helping keep QRpact safe. Your report is in the review
              queue.
            </p>
          )}
          {errorBox}
        </Modal>
      )}
    </>
  );
}
