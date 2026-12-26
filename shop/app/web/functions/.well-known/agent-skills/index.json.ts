import type { PagesFunction } from '../../_shared/cfTypes';
import { corsHeaders, getOriginInfo, sha256Hex } from '../../_shared/agentContext';
import { AGENT_SKILLS } from '../../_shared/agentSkills';

function buildHeaders(): Headers {
  return corsHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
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

export const onRequestHead: PagesFunction = () => {
  return new Response(null, {
    status: 200,
    headers: buildHeaders(),
  });
};

export const onRequestGet: PagesFunction = async (context) => {
  const { origin } = getOriginInfo(context.request);

  const skills = await Promise.all(
    AGENT_SKILLS.map(async (skill) => ({
      name: skill.name,
      type: skill.type,
      description: skill.description,
      url: `${origin}/.well-known/agent-skills/${skill.name}/SKILL.md`,
      digest: `sha256:${await sha256Hex(skill.content)}`,
    }))
  );

  const payload = {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills,
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: buildHeaders(),
  });
};
