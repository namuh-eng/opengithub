"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import type { ProjectSettings } from "@/lib/api";
import {
  organizationProjectAccessSettingsHref,
  organizationProjectDangerSettingsHref,
  organizationProjectFieldSettingsHref,
  organizationProjectSettingsHref,
  organizationProjectTemplateSettingsHref,
  organizationProjectWorkflowSettingsHref,
  organizationProjectWorkspaceHref,
  userProjectAccessSettingsHref,
  userProjectDangerSettingsHref,
  userProjectFieldSettingsHref,
  userProjectSettingsHref,
  userProjectTemplateSettingsHref,
  userProjectWorkflowSettingsHref,
  userProjectWorkspaceHref,
} from "@/lib/navigation";

type ProjectTemplateSettingsPageProps = {
  settings: ProjectSettings;
  scope: "user" | "organization";
  owner: string;
};

function settingsHref(
  scope: "user" | "organization",
  owner: string,
  projectNumber: number,
  key: "general" | "access" | "fields" | "workflows" | "templates" | "danger",
) {
  if (scope === "organization") {
    if (key === "access")
      return organizationProjectAccessSettingsHref(owner, projectNumber);
    if (key === "fields")
      return organizationProjectFieldSettingsHref(owner, projectNumber);
    if (key === "workflows")
      return organizationProjectWorkflowSettingsHref(owner, projectNumber);
    if (key === "templates")
      return organizationProjectTemplateSettingsHref(owner, projectNumber);
    if (key === "danger")
      return organizationProjectDangerSettingsHref(owner, projectNumber);
    return organizationProjectSettingsHref(owner, projectNumber);
  }
  if (key === "access")
    return userProjectAccessSettingsHref(owner, projectNumber);
  if (key === "fields")
    return userProjectFieldSettingsHref(owner, projectNumber);
  if (key === "workflows")
    return userProjectWorkflowSettingsHref(owner, projectNumber);
  if (key === "templates")
    return userProjectTemplateSettingsHref(owner, projectNumber);
  if (key === "danger")
    return userProjectDangerSettingsHref(owner, projectNumber);
  return userProjectSettingsHref(owner, projectNumber);
}

function workspaceHref(
  scope: "user" | "organization",
  owner: string,
  projectNumber: number,
) {
  return scope === "organization"
    ? organizationProjectWorkspaceHref(owner, projectNumber, 1)
    : userProjectWorkspaceHref(owner, projectNumber, 1);
}

function formatDate(value: string | null) {
  if (!value) return "Not saved yet";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

export function ProjectTemplateSettingsPage({
  settings,
  scope,
  owner,
}: ProjectTemplateSettingsPageProps) {
  const [currentSettings, setCurrentSettings] = useState(settings);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  settings = currentSettings;
  const projectNumber = settings.project.number;
  const canManage =
    settings.viewerPermissions.canManageTemplate &&
    settings.dangerState.state === "open";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setFeedback(null);
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(settings.project.id)}/template`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            isTemplate: form.get("isTemplate") === "on",
            title: form.get("templateTitle"),
            description: form.get("templateDescription"),
            isPublic: form.get("isPublic") === "on",
            expectedUpdatedAt: settings.general.updatedAt,
          }),
        },
      );
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          payload?.error?.message ??
            "Project template settings could not be saved.",
        );
      }
      setCurrentSettings(payload as ProjectSettings);
      setFeedback({ kind: "success", message: "Template settings saved." });
    } catch (error) {
      setFeedback({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Project template settings could not be saved.",
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <main
      style={{ maxWidth: 1240, margin: "0 auto", padding: "24px 32px 48px" }}
    >
      <div
        className="row"
        style={{ gap: 10, marginBottom: 18, flexWrap: "wrap" }}
      >
        <Link
          className="btn sm"
          href={workspaceHref(scope, owner, projectNumber)}
        >
          Back to project
        </Link>
        <span
          className={settings.template.isTemplate ? "chip ok" : "chip soft"}
        >
          {settings.template.isTemplate ? "Template" : "Project"}
        </span>
        <span className="chip soft">
          {settings.viewerPermissions.viewerRole ?? "visitor"}
        </span>
      </div>

      <div className="mb-6">
        <p className="t-label" style={{ color: "var(--ink-3)" }}>
          Project settings
        </p>
        <h1 className="t-h1 mt-2">{settings.project.title}</h1>
        <p className="t-body mt-2" style={{ color: "var(--ink-2)" }}>
          Control whether this project can be copied as a reusable template and
          describe the copy source.
        </p>
      </div>

      {feedback ? (
        <div
          className={`chip ${feedback.kind === "success" ? "ok" : "err"} mb-4`}
          role="status"
        >
          {feedback.message}
        </div>
      ) : null}

      <div
        className="grid"
        style={{ gridTemplateColumns: "220px minmax(0, 1fr)", gap: 28 }}
      >
        <nav className="card p-3" aria-label="Project settings">
          <Link
            className="list-row"
            href={settingsHref(scope, owner, projectNumber, "general")}
          >
            General
          </Link>
          <Link
            className="list-row"
            href={settingsHref(scope, owner, projectNumber, "access")}
          >
            Access
          </Link>
          <Link
            className="list-row"
            href={settingsHref(scope, owner, projectNumber, "fields")}
          >
            Fields
          </Link>
          <Link
            className="list-row"
            href={settingsHref(scope, owner, projectNumber, "workflows")}
          >
            Workflows
          </Link>
          <span
            className="list-row"
            aria-current="page"
            style={{ color: "var(--accent)" }}
          >
            Templates
          </span>
          <Link
            className="list-row"
            href={settingsHref(scope, owner, projectNumber, "danger")}
          >
            Danger Zone
          </Link>
        </nav>

        <section className="grid gap-4">
          <form className="card p-5" onSubmit={handleSubmit}>
            <div
              className="row between"
              style={{ gap: 16, alignItems: "flex-start" }}
            >
              <div>
                <p className="t-label" style={{ color: "var(--ink-3)" }}>
                  Template source
                </p>
                <h2 className="t-h2 mt-2">Reusable project template</h2>
                <p className="t-sm mt-2" style={{ color: "var(--ink-3)" }}>
                  Template projects expose their fields, workflows, views, and
                  README as copyable starting points.
                </p>
              </div>
              {!canManage ? <span className="chip warn">Read-only</span> : null}
            </div>

            <label
              className="row t-sm"
              style={{ gap: 8, marginTop: 18, justifyContent: "flex-start" }}
            >
              <input
                defaultChecked={settings.template.isTemplate}
                disabled={!canManage}
                name="isTemplate"
                type="checkbox"
              />
              Set this project as a template
            </label>
            <label
              className="row t-sm"
              style={{ gap: 8, marginTop: 10, justifyContent: "flex-start" }}
            >
              <input
                defaultChecked={settings.template.isPublic}
                disabled={!canManage}
                name="isPublic"
                type="checkbox"
              />
              Allow copies from visible users
            </label>

            <div
              className="grid mt-4"
              style={{
                gap: 14,
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              }}
            >
              <label>
                <span className="t-label">Template title</span>
                <input
                  className="input mt-2"
                  defaultValue={
                    settings.template.title ?? settings.general.title
                  }
                  disabled={!canManage}
                  name="templateTitle"
                />
              </label>
              <label>
                <span className="t-label">Copy-source information</span>
                <textarea
                  className="input mt-2"
                  defaultValue={settings.template.description ?? ""}
                  disabled={!canManage}
                  name="templateDescription"
                  rows={4}
                />
              </label>
            </div>

            <div
              className="card mt-4 p-4"
              style={{ background: "var(--surface-2)" }}
            >
              <p className="t-label" style={{ color: "var(--ink-3)" }}>
                Current source
              </p>
              <p className="t-sm mt-2" style={{ color: "var(--ink-2)" }}>
                {settings.template.isTemplate
                  ? "Copies start from this project's current fields, workflows, views, README, and repository defaults."
                  : "This project is not currently available as a template."}
              </p>
              <p className="t-xs mt-2">
                Template record: {settings.template.templateId ?? "not created"}{" "}
                · saved {formatDate(settings.template.createdAt)}
              </p>
            </div>

            {!canManage ? (
              <p className="t-xs mt-4" style={{ color: "var(--ink-3)" }}>
                Only project admins can manage template settings on open
                projects.
              </p>
            ) : null}
            <button
              className="btn primary mt-4"
              disabled={!canManage || pending}
              type="submit"
            >
              {pending ? "Saving..." : "Save template"}
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
