import type { PagesEnv, PagesFunction } from '../../../_shared/cfTypes';
import { corsHeaders } from '../../../_shared/agentContext';
import { getAgentSkillByName } from '../../../_shared/agentSkills';

function extractSkillParam(param: string | string[] | undefined): string {
  if (Array.isArray(param)) {
    return typeof param[0] === 'string' ? param[0] : '';
  }
  return typeof param === 'string' ? param : '';
}

function buildMarkdownHeaders(): Headers {
  return corsHeaders({
    'Content-Type': 'text/markdown; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
  });
}

function buildNotFoundHeaders(): Headers {
  return corsHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
  });
}

export const onRequestOptions: PagesFunction = () => {
  return new Response(null, {
    status: 204,
    headers: corsHeaders({
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
    }),
  });
};

export const onRequestHead: PagesFunction<PagesEnv, 'skill'> = (context) => {
  const skillName = extractSkillParam(context.params.skill);
  const skill = getAgentSkillByName(skillName);

  if (!skill) {
    return new Response(null, {
      status: 404,
      headers: buildNotFoundHeaders(),
    });
  }

  return new Response(null, {
    status: 200,
    headers: buildMarkdownHeaders(),
  });
};

export const onRequestGet: PagesFunction<PagesEnv, 'skill'> = (context) => {
  const skillName = extractSkillParam(context.params.skill);
  const skill = getAgentSkillByName(skillName);

  if (!skill) {
    return new Response(JSON.stringify({ ok: false, error: 'Skill not found' }), {
      status: 404,
      headers: buildNotFoundHeaders(),
    });
  }

  return new Response(skill.content, {
    status: 200,
    headers: buildMarkdownHeaders(),
  });
};
