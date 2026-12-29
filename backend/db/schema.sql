-- SynthUX PostgreSQL Schema (Phase 4)
-- Designed for PostgreSQL 18

-- 1. USERS: People who log into SynthUX
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'developer' CHECK (role IN ('developer', 'qa', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. PROJECTS: Websites / repositories owned by a user (1 User -> Many Projects)
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  base_url TEXT NOT NULL,
  github_repo TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. MISSIONS: A single UX testing run against a target URL (1 Project -> Many Missions)
CREATE TABLE IF NOT EXISTS missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  target_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'queued', 'running', 'completed', 'failed', 'stopped')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

-- 4. AGENTS: Individual AI personas spawned inside a mission (1 Mission -> Many Agents)
CREATE TABLE IF NOT EXISTS agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  persona TEXT NOT NULL
    CHECK (persona IN (
      'first_time_visitor',
      'accessibility_user',
      'mobile_user',
      'ecommerce_customer',
      'experienced_user'
    )),
  persona_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idle'
    CHECK (status IN ('idle', 'running', 'completed', 'failed', 'stopped')),
  current_url TEXT NOT NULL,
  step_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. AGENT_SESSIONS: Playwright browser execution context for an agent (1 Agent -> Many Sessions)
CREATE TABLE IF NOT EXISTS agent_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  viewport_width INTEGER NOT NULL DEFAULT 1280,
  viewport_height INTEGER NOT NULL DEFAULT 800,
  browser_name TEXT NOT NULL DEFAULT 'chromium',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

-- 6. TEST_RESULTS: Summary outcome for a mission (1 Mission -> 1 Test Result)
CREATE TABLE IF NOT EXISTS test_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL UNIQUE REFERENCES missions(id) ON DELETE CASCADE,
  total_steps INTEGER NOT NULL DEFAULT 0,
  total_defects INTEGER NOT NULL DEFAULT 0,
  ux_score INTEGER CHECK (ux_score BETWEEN 0 AND 100),
  summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. DEFECTS: Visual, accessibility, functional, or UX bugs discovered (1 Mission/Agent -> Many Defects)
CREATE TABLE IF NOT EXISTS defects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  category TEXT NOT NULL CHECK (category IN ('visual', 'accessibility', 'functional', 'ux')),
  page_url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. SCREENSHOTS: Metadata & S3 object keys (never raw image bytes in SQL!)
CREATE TABLE IF NOT EXISTS screenshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  session_id UUID REFERENCES agent_sessions(id) ON DELETE SET NULL,
  step_number INTEGER NOT NULL,
  page_url TEXT NOT NULL,
  s3_bucket TEXT NOT NULL,
  s3_key TEXT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. TELEMETRY: Live step-by-step agent actions & reasoning logs
CREATE TABLE IF NOT EXISTS telemetry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mission_id UUID NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  message TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. GITHUB_ISSUES: Automated GitHub issue & self-healing PR tracking (1 Defect -> 1 GitHub Issue)
CREATE TABLE IF NOT EXISTS github_issues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  defect_id UUID NOT NULL UNIQUE REFERENCES defects(id) ON DELETE CASCADE,
  repo_full_name TEXT NOT NULL,
  issue_number INTEGER NOT NULL,
  issue_url TEXT NOT NULL,
  pr_number INTEGER,
  pr_url TEXT,
  sync_status TEXT NOT NULL DEFAULT 'open'
    CHECK (sync_status IN ('open', 'pr_opened', 'merged', 'closed', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- INDEXES: Speed up the queries SynthUX runs most often
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_missions_status_created ON missions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agents_mission_id ON agents(mission_id);
CREATE INDEX IF NOT EXISTS idx_defects_mission_severity ON defects(mission_id, severity);
CREATE INDEX IF NOT EXISTS idx_screenshots_mission_step ON screenshots(mission_id, step_number);
CREATE INDEX IF NOT EXISTS idx_telemetry_mission_created ON telemetry(mission_id, created_at DESC);
