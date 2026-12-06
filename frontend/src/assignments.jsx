import { useState } from "react";
import {
  Badge,
  days,
  dateText,
  Form,
  Icon,
  Modal,
  Page,
  points,
  timeText,
  WeekPicker,
} from "./ui";

export function Task({ task, me, open, readOnly = false, highlighted = false, dayView = false }) {
  const statusLabel = task.status === "completed" ? "Done" : "Pending";
  return (
    <article className={"task" + (highlighted ? " task-highlighted" : "") + (dayView && !highlighted ? " task-muted" : "")}>
      <div className="row">
        {dayView ? <h3>{task.responsible_name} - {task.name} - {statusLabel}</h3> : <h3>{task.name}</h3>}
        {!dayView && <Badge status={task.status} />}
      </div>
      {!dayView && <p>
        {dateText(task.due_date)} · {points(task.workload_points)} pts
      </p>}
      <p>
        Responsible resident <strong>{task.responsible_name}</strong>
        {task.responsible_id !== task.resident_id && (
          <>
            <br />
            Originally assigned to {task.original_name}
          </>
        )}
      </p>
      {task.completed_at && (
        <p>Completed {timeText(task.completed_at)} · Manila</p>
      )}
      <div className="actions">
        <button
          className="small"
          onClick={() => open(task, "details", readOnly)}
        >
          Details
        </button>
        {!readOnly &&
          task.status === "pending" &&
          task.responsible_id === me.resident_id && (
            <button
              className="small primary"
              onClick={() => open(task, "complete")}
            >
              Mark as complete
            </button>
          )}
      </div>
    </article>
  );
}

export function Assignments({ data, me, week, onWeek, write, open, refresh}) {
  const [mine, setMine] = useState(false);
  const [selectedDay, setSelectedDay] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [result, setResult] = useState(null);
  const tasks = data.filter((task) => {
    if (selectedDay && task.due_date !== selectedDay) return false;
    return !mine || task.responsible_id === me.resident_id;
  });

  return (
    <Page
      title="Weekly assignments"
      extra={
        <div className="assignment-week-picker">
          <WeekPicker week={week} onWeek={(value) => { setSelectedDay(null); onWeek(value); }} selectedDay={selectedDay} onSelectDay={setSelectedDay} />
        </div>
      }
    >
      <section className="card">
        <div className="row assignment-controls">
          <div className="pill-tabs">
            <button
              className={mine ? "" : "active"}
              aria-pressed={!mine}
              onClick={() => setMine(false)}
            >
              <Icon name="chores" className="assignment-control-icon" />
              All chores
            </button>
            <button
              className={mine ? "active" : ""}
              aria-pressed={mine}
              onClick={() => setMine(true)}
            >
              <Icon name="profile" className="assignment-control-icon" />
              My chores
            </button>
          </div>
          {week >= me.current_week ? (
            <div className="assignment-actions">
              <button className="primary" onClick={() => setConfirm("generate")}><Icon name="assignments" className="assignment-control-icon" />Generate assignments</button>
              {data.length > 0 && <button onClick={() => setConfirm("rebuild")}><Icon name="workload" className="assignment-control-icon" />Update assignments</button>}
            </div>
          ) : (
            <span className="badge">Past week</span>
          )}
        </div>
        {result?.week === week && (
          <div id="generation-notice" className="notice" role="status">
            {result.created.length} new assignments · {result.existing_count}{" "}
            existing assignments kept.
            {result.warnings.length > 0 && (
              <ul>
                {result.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {tasks.length ? (
          tasks.map((task) => (
            <Task key={task.assignment_id} task={task} me={me} open={open} dayView={!!selectedDay} highlighted={!!selectedDay && task.responsible_id === me.resident_id} />
          ))
        ) : (
          <p className="empty">No assignments to show for this week.</p>
        )}
      </section>
      {confirm && (
        <Modal
          title={confirm === "rebuild" ? "Update this week’s assignments?" : "Generate this week’s assignments?"}
          onClose={() => setConfirm(null)}
        >
          <Form
            label={confirm === "rebuild" ? "Update assignments" : "Generate assignments"}
            onSave={async () => {
              const generated = await write(confirm === "rebuild" ? "/weeks/rebuild" : "/weeks/generate", "POST", {
                start_date: week,
              });
              setResult({ ...generated, week });
              setConfirm(null);

              if (refresh) refresh();
            }}
          >
            <p>
              {confirm === "rebuild"
                ? <>Replace pending assignments for the week beginning {dateText(week)} using current chore schedules. Completed chores or any delegation history prevent rebuilding this week.</>
                : <>Generate missing chores for the week beginning {dateText(week)}.</>}
            </p>
          </Form>
        </Modal>
      )}
    </Page>
  );
}

export function TaskDialog({
  task,
  mode,
  readOnly,
  me,
  request,
  write,
  setMode,
  close,
}) {
  const [substitutes, setSubstitutes] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const path = "/assignments/" + task.assignment_id;
  const canComplete =
    !readOnly &&
    task.status === "pending" &&
    task.responsible_id === me.resident_id;
  const canDelegate =
    !readOnly &&
    task.status === "pending" &&
    task.resident_id === me.resident_id &&
    !task.delegation_status;
  const rationale = task.rationale;

  async function getSubstitutes() {
    setLoading(true);
    setError("");
    try {
      setSubstitutes(await request(path + "/substitutes"));
      setMode("delegate");
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      title={
        mode === "complete"
          ? "Mark this chore as completed?"
          : mode === "delegate"
            ? "Request a substitute"
            : task.name
      }
      onClose={close}
    >
      {mode === "complete" && (
        <Form
          label="Confirm"
          onSave={async () => {
            await write(path + "/complete", "POST");
            close();
          }}
        >
          <p>
            {task.name} · {points(task.workload_points)} points. Completion also
            cancels any pending substitute request.
          </p>
        </Form>
      )}
      {mode === "delegate" &&
        (substitutes?.length ? (
          <Form
            label="Send request"
            onSave={async (data) => {
              await write(path + "/delegations", "POST", {
                substitute_resident_id: Number(data.get("substitute")),
                reason: data.get("reason"),
              });
              close();
            }}
          >
            <p>Responsibility stays with you until the substitute accepts.</p>
            <label>
              Available resident
              <select name="substitute">
                {substitutes.map((person) => (
                  <option key={person.resident_id} value={person.resident_id}>
                    {person.name} · {points(person.points)} pts this week
                  </option>
                ))}
              </select>
            </label>
            <label>
              Reason
              <textarea name="reason" maxLength={1000} required />
            </label>
          </Form>
        ) : (
          <p className="empty">No substitutes are available on the due day.</p>
        ))}
      {mode === "details" && (
        <>
          <p>{task.description}</p>
          <div className="row">
            <Badge status={task.status} />
            <strong>{points(task.workload_points)} frozen pts</strong>
          </div>
          <p>
            Due {dateText(task.due_date)}
            <br />
            Originally assigned to {task.original_name}
            <br />
            Responsible resident {task.responsible_name}
          </p>
          {task.completed_at && (
            <p>Completed {timeText(task.completed_at)} · Manila</p>
          )}
          {task.delegation_status && (
            <p>
              Delegation <Badge status={task.delegation_status} />
            </p>
          )}
          {rationale && (
            <details>
              <summary>Why this assignment?</summary>
              <p>{rationale.basis}</p>
              <dl className="rationale">
                <dt>Collective intensity</dt>
                <dd>
                  {points(rationale.score)} ({rationale.rating_count} ratings)
                </dd>
                <dt>Available on</dt>
                <dd>{days[rationale.available_weekday - 1]}</dd>
                <dt>Historical average</dt>
                <dd>{points(rationale.historical_average)}</dd>
                <dt>Planned points before allocation</dt>
                <dd>{points(rationale.planned_before)}</dd>
                <dt>Adjusted burden</dt>
                <dd>{points(rationale.adjusted_burden)}</dd>
                <dt>History weeks</dt>
                <dd>
                  {rationale.history_weeks.map(dateText).join(", ") || "None"}
                </dd>
              </dl>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Eligible resident ID</th>
                      <th>Burden</th>
                      <th>Chores</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rationale.candidates.map((candidate) => (
                      <tr key={candidate.resident_id}>
                        <td>{candidate.resident_id}</td>
                        <td>{points(candidate.burden)}</td>
                        <td>{candidate.current_chores}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="actions">
            {canComplete && (
              <button className="primary" onClick={() => setMode("complete")}>
                Mark as complete
              </button>
            )}
            {canDelegate && (
              <button onClick={getSubstitutes} disabled={loading}>
                Request substitute
              </button>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
