import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Account, Availability, Welcome } from "./accounts";
import { accountAvatar } from "./ui";
import { api } from "./api";
import { Assignments, TaskDialog } from "./assignments";
import { Chores } from "./chores";
import { Dashboard } from "./dashboard";
import { Delegations, Profile, Rules, Statistics } from "./resident-pages";
import { avatar, Brand, Icon, Modal, Page } from "./ui";
import "./react.css";
import "./desktop.css";

const publicRoutes = ["welcome", "start", "login", "signup"];
const links = {
  home: "Home",
  chores: "Chores & Ratings",
  availability: "My Availability",
  assignments: "Assignments",
  delegations: "Delegations",
  statistics: "Statistics",
  rules: "Dorm Rules",
};
const quickLinks = {
  home: "Home",
  assignments: "Assignments",
  chores: "Chores",
  profile: "Profile",
};
const authenticatedRoutes = [
  ...Object.keys(links),
  "profile",
  "setup-complete",
];
const readHash = () => location.hash.slice(1) || "welcome";
const navigate = (page) => {
  location.hash = page;
};

function Navigation({ me, page, pending }) {
  const [menu, setMenu] = useState(false);
  function navLinks(items) {
    return Object.entries(items).map(([key, label]) => (
      <button
        key={key}
        className={key === page ? "active" : ""}
        aria-current={key === page ? "page" : undefined}
        onClick={() => {
          navigate(key);
          setMenu(false);
        }}
      >
        <Icon name={key} className="nav-icon" />
        <span>{label}</span>
        {key === "delegations" && pending > 0 && (
          <span className="badge">{pending}</span>
        )}
      </button>
    ));
  }
  return (
    <>
      <header className="topbar">
        <button
          className="menu-toggle"
          onClick={() => setMenu(!menu)}
          aria-label="Main navigation"
          aria-expanded={menu}
        >
          <Icon name="menu" />
        </button>
        <a href="#home" aria-label="Dormie home" onClick={() => setMenu(false)}>
          <Brand />
        </a>
        <nav aria-label="Main navigation" className={menu ? "menu-open" : ""}>
          {navLinks(links)}
        </nav>
        <button
          className="account"
          onClick={() => {
            navigate("profile");
            setMenu(false);
          }}
          aria-label="My profile"
        >
          <img src={accountAvatar(me.resident_id)} alt="" />
        </button>
      </header>
      <nav className="mobile-nav" aria-label="Quick navigation">
        {navLinks(quickLinks)}
      </nav>
    </>
  );
}

function useResource(path, revision, request, refreshKey = path) {
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!path) {
      setResult(null);
      return;
    }
    const controller = new AbortController();
    request(path, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ path, request, data });
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ path, request, error });
      },
    );
    return () => controller.abort();
  }, [path, revision, request, refreshKey]);

  return path && result?.path === path && result.request === request
    ? result
    : null;
}

function App() {
  const [route, setRoute] = useState(readHash);
  const [me, setMe] = useState(undefined);
  const [initError, setInitError] = useState(null);
  const [week, setWeek] = useState(null);
  const [viewed, setViewed] = useState(null);
  const [revision, setRevision] = useState(0);
  const [onboarding, setOnboarding] = useState(false);
  const [ownStats, setOwnStats] = useState(false);
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    function change() {
      setRoute(readHash());
      setDialog(null);
      if (readHash() !== "statistics") setOwnStats(false);
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);

  const initialize = useCallback(async () => {
    setInitError(null);
    try {
      const session = await api("/me");
      setMe(session);
      setWeek(session.current_week);
      setViewed(session.resident_id);
      setOnboarding(
        sessionStorage.getItem("dormieSetup") === String(session.resident_id),
      );
    } catch (error) {
      if (error.status === 401) setMe(null);
      else setInitError(error);
    }
  }, []);

  useEffect(() => {
    initialize();
  }, [initialize]);

  const csrf = me?.csrf;
  const request = useCallback(
    async (path, options) => {
      try {
        return await api(path, { ...options, csrf });
      } catch (error) {
        if (csrf && error.status === 401 && !options?.signal?.aborted) {
          setMe(null);
          setDialog(null);
          navigate("login");
        }
        throw error;
      }
    },
    [csrf],
  );

  async function authenticated(newAccount) {
    const session = await api("/me");
    localStorage.setItem("dormieReturning", "1");
    if (newAccount)
      sessionStorage.setItem("dormieSetup", String(session.resident_id));
    setMe(session);
    setWeek(session.current_week);
    setViewed(session.resident_id);
    setOnboarding(newAccount);
    navigate(newAccount ? "availability" : "home");
  }

  async function write(path, method, body) {
    const saved = await request(path, { method, body });
    setRevision((value) => value + 1);
    // A successful write should remain successful even if reloading the profile fails.
    request("/me")
      .then((session) => {
        setMe((current) => (current?.csrf === csrf ? session : current));
      })
      .catch(() => {});
    return saved;
  }

  async function logout(target) {
    await request("/auth/logout", { method: "POST" });
    sessionStorage.removeItem("dormieSetup");
    setOnboarding(false);
    setMe(null);
    navigate(target);
  }

  const page = me
    ? route === "welcome" || authenticatedRoutes.includes(route)
      ? route
      : "home"
    : publicRoutes.includes(route)
      ? route
      : "login";

  useEffect(() => {
    if (me !== undefined && page !== route && route === readHash())
      navigate(page);
  }, [me, page, route]);

  const startQuery = "?start=" + week;
  const dashboard = me && week && viewed && page === "home";
  const paths = {
    availability: "/availability",
    chores: "/chores",
    assignments: "/assignments" + startQuery,
    statistics: "/statistics" + startQuery,
    home: "/residents/" + viewed + "/status" + startQuery,
  };
  const resource = useResource(
    me && week ? paths[page] : null,
    revision,
    request,
  );
  const directory = useResource(
    dashboard ? "/residents" : null,
    revision,
    request,
  );
  const homeAssignments = useResource(
    dashboard ? "/assignments" + startQuery : null,
    revision,
    request,
    "home-assignments",
  );
  const delegations = useResource(
    me && page !== "welcome" ? "/delegations" : null,
    revision,
    request,
    page,
  );
  const assignment = useResource(
    dialog ? "/assignments/" + dialog.id : null,
    revision,
    request,
  );
  const incoming =
    delegations?.data?.filter(
      (item) =>
        item.status === "pending" &&
        item.substitute_resident_id === me?.resident_id,
    ).length || 0;

  function retry() {
    setRevision((value) => value + 1);
  }
  function open(task, mode, readOnly = false) {
    setDialog({ id: task.assignment_id, mode, readOnly });
  }

  if (initError)
    return (
      <Page title="Could not load Dormie" compact>
        <p role="alert">{initError.message}</p>
        <button onClick={initialize}>Retry</button>
      </Page>
    );
  if (me === undefined)
    return (
      <main className="loading" role="status">
        Loading Dormie…
      </main>
    );
  if (page === "welcome") return <Welcome me={me} navigate={navigate} />;
  if (!me)
    return <Account key={page} page={page} onAuthenticated={authenticated} />;

  const error =
    resource?.error ||
    (page === "home" && directory?.error) ||
    (page === "delegations" && delegations?.error);
  const data = resource?.data;
  let content;
  if (error) {
    content = (
      <Page title="Could not load this page" compact>
        <p role="alert">{error.message}</p>
        <button onClick={retry}>Retry</button>
        {page === "home" && viewed !== me.resident_id && (
          <button onClick={() => setViewed(me.resident_id)}>
            Return to my status
          </button>
        )}
      </Page>
    );
  } else if (page === "home" && directory?.data) {
    content = (
      <Dashboard
        me={me}
        residents={directory.data}
        viewed={viewed}
        setViewed={setViewed}
        status={data}
        allAssignments={homeAssignments?.data ?? null}
        week={week}
        onWeek={setWeek}
        open={open}
        pending={incoming}
      />
    );
  } else if (page === "availability" && data) {
    content = (
      <Availability
        data={data}
        write={write}
        onboarding={onboarding}
        navigate={navigate}
      />
    );
  } else if (page === "chores" && data) {
    content = (
      <Chores
        data={data}
        write={write}
        onboarding={onboarding}
        finish={() => {
          sessionStorage.removeItem("dormieSetup");
          setOnboarding(false);
          navigate("home");
        }}
      />
    );
  } else if (page === "assignments" && data) {
    content = (
      <Assignments
        data={data}
        me={me}
        week={week}
        onWeek={setWeek}
        write={write}
        open={open}
        refresh={retry}
      />
    );
  } else if (page === "delegations" && delegations?.data) {
    content = <Delegations data={delegations.data} me={me} write={write} />;
  } else if (page === "statistics" && data) {
    content = (
      <Statistics
        data={data}
        me={me}
        week={week}
        onWeek={setWeek}
        ownStats={ownStats}
      />
    );
  } else if (page === "rules") {
    content = <Rules />;
  } else if (page === "profile") {
    content = (
      <Profile
        me={me}
        write={write}
        request={request}
        removeSelf={async () => {
          await write("/me/remove", "POST", {});
          sessionStorage.removeItem("dormieSetup");
          setOnboarding(false);
          setMe(null);
          navigate("welcome");
        }}
        logout={logout}
        resume={() => {
          sessionStorage.setItem("dormieSetup", String(me.resident_id));
          setOnboarding(true);
          navigate("availability");
        }}
        myStats={() => {
          setOwnStats(true);
          navigate("statistics");
        }}
      />
    );
  } else if (page === "setup-complete") {
    content = (
      <Page title="Welcome to Dormie!" compact>
        <a className="button primary" href="#home">
          Enter Dormie
        </a>
      </Page>
    );
  } else {
    content = (
      <main className="loading" id="main" role="status">
        Loading…
      </main>
    );
  }

  return (
    <>
      <Navigation me={me} page={page} pending={incoming} />
      {content}
      {dialog &&
        (assignment?.data ? (
          <TaskDialog
            task={assignment.data}
            mode={dialog.mode}
            readOnly={dialog.readOnly}
            me={me}
            request={request}
            write={write}
            setMode={(mode) =>
              setDialog((current) =>
                current?.id === dialog.id ? { ...current, mode } : current,
              )
            }
            close={() => setDialog(null)}
          />
        ) : (
          <Modal title="Assignment details" onClose={() => setDialog(null)}>
            {assignment?.error ? (
              <>
                <p role="alert">{assignment.error.message}</p>
                <button onClick={retry}>Retry</button>
              </>
            ) : (
              <p role="status">Loading assignment…</p>
            )}
          </Modal>
        ))}
    </>
  );
}

createRoot(document.getElementById("app")).render(<App />);
