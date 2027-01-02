import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/roleGuard.js';
import { getAdminClient } from '../../config/supabase.js';
import { parseDateToISO, parseStringArray } from '../../utils/importUtils.js';
import * as XLSX from 'xlsx';
import { validate } from '../../middlewares/validate.js';
import { exportLimiter } from '../../middlewares/rateLimiter.js';
import { memoryCache } from '../../services/cacheService.js';
import {
  adminExportQuerySchema,
  adminAppSettingsSchema,
  adminPatchDevicesSchema,
  adminDeleteDevicesSchema,
  adminImportUsersSchema,
  adminImportDecksSchema,
  adminImportGroupsSchema,
  generatePassword,
} from '@huytutor/shared';

const router = Router();
router.use('/admin', requireAuth, requireRole('ADMIN'));

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
function isUUID(str: string): boolean {
  return UUID_REGEX.test(str);
}

async function resolveDefaultSystemGroup(supabase: any): Promise<{ id: string; name?: string; is_system?: boolean; system_type?: string | null } | null> {
  const { data: registeredGroup } = await supabase
    .from('groups')
    .select('id, name, is_system, system_type')
    .eq('is_system', true)
    .eq('system_type', 'SYSTEM_REGISTERED')
    .limit(1)
    .maybeSingle();

  if (registeredGroup) return registeredGroup;

  const { data: fallbackSysGroup } = await supabase
    .from('groups')
    .select('id, name, is_system, system_type')
    .eq('is_system', true)
    .limit(1)
    .maybeSingle();

  return fallbackSysGroup || null;
}

async function findDeckByIdOrTitle(supabase: any, identifier: string): Promise<{ id: string; title?: string } | null> {
  const clean = identifier.trim().replace(/^["']|["']$/g, '');
  if (!clean) return null;
  if (isUUID(clean)) {
    const { data } = await supabase.from('decks').select('id, title').eq('id', clean).maybeSingle();
    if (data) return data;
  }
  const { data } = await supabase.from('decks').select('id, title').eq('title', clean).maybeSingle();
  return data || null;
}

async function findGroupByIdOrName(supabase: any, identifier: string): Promise<{ id: string; name?: string; is_system?: boolean; system_type?: string | null } | null> {
  const clean = identifier.trim().replace(/^["']|["']$/g, '');
  if (!clean) return null;
  if (isUUID(clean)) {
    const { data } = await supabase.from('groups').select('id, name, is_system, system_type').eq('id', clean).maybeSingle();
    if (data) return data;
  }
  const { data } = await supabase.from('groups').select('id, name, is_system, system_type').eq('name', clean).maybeSingle();
  return data || null;
}

async function findUserByIdOrEmail(supabase: any, identifier: string): Promise<{ id: string; email?: string } | null> {
  const clean = identifier.trim().replace(/^["']|["']$/g, '');
  if (!clean) return null;
  if (clean.includes('@')) {
    const { data } = await supabase.from('users').select('id, email').eq('email', clean.toLowerCase()).maybeSingle();
    if (data) return data;
  }
  if (isUUID(clean)) {
    const { data } = await supabase.from('users').select('id, email').eq('id', clean).maybeSingle();
    if (data) return data;
  }
  return null;
}


function sanitizeCsvField(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') return JSON.stringify(val);
  const str = String(val);
  // SEC-009: Neutralize formula injection characters (=, +, -, @, tab, CR)
  const sanitized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return sanitized.replace(/"/g, '""');
}

function jsonToCsv(items: any[], columns: string[]): string {
  const header = columns.join(',');
  const rows = items.map(item =>
    columns
      .map(col => `"${sanitizeCsvField(item[col])}"`)
      .join(',')
  );
  return [header, ...rows].join('\n');
}

function sendXlsx(res: Response, items: any[], filename: string) {
  const worksheet = XLSX.utils.json_to_sheet(items);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Sheet1');
  const buf = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
  res.send(buf);
}

// ─── DEVICES ─────────────────────────────────────────────────────────────────

// GET /admin/devices
router.get('/admin/devices', async (req: Request, res: Response) => {
  const userId = req.query.user_id as string;
  const supabase = getAdminClient();

  if (userId) {
    const { data: devices } = await supabase
      .from('user_devices')
      .select('*')
      .eq('user_id', userId)
      .order('last_seen', { ascending: false });
    return res.status(200).json({ devices: devices ?? [] });
  }

  const { data: setting } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', 'global_max_devices')
    .single();

  return res.status(200).json({ global_max_devices: parseInt(setting?.value ?? '3', 10) });
});

// PATCH /admin/devices
const adminPatchDevicesHandler = async (req: Request, res: Response) => {
  const body = req.body;
  const supabase = getAdminClient();

  if (body.global_max_devices !== undefined) {
    await supabase.from('app_settings').upsert(
      { key: 'global_max_devices', value: String(body.global_max_devices) },
      { onConflict: 'key' }
    );
    return res.status(200).json({ success: true });
  }

  if (body.user_id && body.max_devices !== undefined) {
    await supabase
      .from('users')
      .update({ max_devices: body.max_devices === null ? null : Number(body.max_devices) })
      .eq('id', body.user_id);
    return res.status(200).json({ success: true });
  }

  return res.status(400).json({ error: 'Invalid body' });
};
router.patch('/admin/devices', validate({ body: adminPatchDevicesSchema }), adminPatchDevicesHandler);
router.put('/admin/devices', validate({ body: adminPatchDevicesSchema }), adminPatchDevicesHandler);

// DELETE /admin/devices
router.delete('/admin/devices', validate({ body: adminDeleteDevicesSchema }), async (req: Request, res: Response) => {
  const body = req.body;
  const supabase = getAdminClient();

  if (body.device_id && body.user_id) {
    await supabase
      .from('user_devices')
      .delete()
      .eq('device_id', body.device_id)
      .eq('user_id', body.user_id);
    await supabase
      .from('user_sessions')
      .update({ is_revoked: true })
      .eq('device_id', body.device_id)
      .eq('user_id', body.user_id);
    memoryCache.invalidateUserTokens(body.user_id);
    return res.status(200).json({ success: true });
  }

  if (body.user_id && !body.device_id) {
    await supabase.from('user_devices').delete().eq('user_id', body.user_id);
    await supabase.from('user_sessions').update({ is_revoked: true }).eq('user_id', body.user_id);
    memoryCache.invalidateUserTokens(body.user_id);
    return res.status(200).json({ success: true });
  }

  return res.status(400).json({ error: 'device_id or user_id required' });
});

// ─── REFERENCES ──────────────────────────────────────────────────────────────

// GET /admin/references
router.get('/admin/references', async (_req: Request, res: Response) => {
  const supabase = getAdminClient();
  const [decksRes, groupsRes] = await Promise.all([
    supabase.from('decks').select('id, title').order('title'),
    supabase.from('groups').select('id, name').order('name'),
  ]);

  return res.status(200).json({
    decks: decksRes.data ?? [],
    groups: groupsRes.data ?? [],
    error: decksRes.error || groupsRes.error,
  });
});

// ─── IMPORTS ─────────────────────────────────────────────────────────────────

// POST /admin/import/users
router.post('/admin/import/users', validate({ body: adminImportUsersSchema }), async (req: Request, res: Response) => {
  const body = req.body;
  const rows = Array.isArray(body) ? body : [body];
  const supabase = getAdminClient();
  const results = [];

  for (const row of rows) {
    const rawEmail = typeof row.email === 'string' ? row.email.trim() : (row.email ? String(row.email).trim() : '');
    const cleanEmail = rawEmail.toLowerCase();
    const rawGroupId = typeof row.group_id === 'string' ? row.group_id.trim() : (row.group_id ? String(row.group_id).trim() : '');
    const role = (row.role ? String(row.role).trim().toUpperCase() : 'USER');
    const deckList = parseStringArray(row.deck);
    const expireAt = parseDateToISO(row.expire_at);

    if (!cleanEmail || !cleanEmail.includes('@')) {
      results.push({ email: rawEmail || 'N/A', status: 'error', error: 'Email không hợp lệ' });
      continue;
    }

    // 1. Kiểm tra nhóm tồn tại (an toàn cả UUID lẫn tên nhóm, hoặc tự phân giải nhóm hệ thống mặc định)
    const targetGroup = rawGroupId
      ? await findGroupByIdOrName(supabase, rawGroupId)
      : await resolveDefaultSystemGroup(supabase);
    if (!targetGroup) {
      results.push({
        email: cleanEmail,
        status: 'error',
        error: 'Group ID hoặc Tên nhóm không tồn tại',
      });
      continue;
    }

    const actualGroupId = targetGroup.id;

    if (role === 'SUBADMIN') {
      if (targetGroup.is_system) {
        results.push({
          email: cleanEmail,
          status: 'error',
          error: 'SUBADMIN phải thuộc nhóm người dùng (is_system=false)',
        });
        continue;
      }
    }

    // 2. Kiểm tra tài khoản đã tồn tại trong public.users
    const { data: existingUser } = await supabase
      .from('users')
      .select('id, email, password_hash, role')
      .eq('email', cleanEmail)
      .maybeSingle();

    let userId: string;

    if (!existingUser) {
      // User mới: băm mật khẩu từ file (nếu trống dùng mặc định 'goidangkyflashcard')
      userId = crypto.randomUUID();
      const rawPw = row.password !== undefined && row.password !== null ? String(row.password).trim() : '';
      const initialPassword = rawPw || 'goidangkyflashcard';
      const hashedPassword = await bcrypt.hash(initialPassword, 10);

      const { error: insertErr } = await supabase.from('users').insert({
        id: userId,
        email: cleanEmail,
        password_hash: hashedPassword,
        role,
        full_name: cleanEmail.split('@')[0],
        is_active: true,
      });

      if (insertErr) {
        results.push({
          email: cleanEmail,
          status: 'error',
          error: `Lỗi tạo tài khoản: ${insertErr.message}`,
        });
        continue;
      }
    } else {
      // User đã tồn tại:
      // Quy tắc: Nếu cột password hash đã có giá trị thì giữ nguyên cột password_hash trên db, không chỉnh sửa!
      // Chỉ khi cột password_hash chưa có giá trị mới ghi mới.
      userId = existingUser.id;
      const updatePayload: any = { role, is_active: true };

      if (!existingUser.password_hash) {
        const rawPw = row.password !== undefined && row.password !== null ? String(row.password).trim() : '';
        const pwdToHash = rawPw || 'goidangkyflashcard';
        updatePayload.password_hash = await bcrypt.hash(pwdToHash, 10);
      }

      const { error: updateErr } = await supabase
        .from('users')
        .update(updatePayload)
        .eq('id', userId);

      if (updateErr) {
        results.push({
          email: cleanEmail,
          status: 'error',
          error: `Lỗi cập nhật tài khoản: ${updateErr.message}`,
        });
        continue;
      }
    }

    // 3. Gán nhóm vào group_users
    const { error: guErr } = await supabase.from('group_users').upsert(
      { group_id: actualGroupId, user_id: userId, is_subadmin: role === 'SUBADMIN' },
      { onConflict: 'group_id,user_id' }
    );

    if (guErr) {
      results.push({
        email: cleanEmail,
        status: 'error',
        error: `Lỗi gán nhóm: ${guErr.message}`,
      });
      continue;
    }

    // 4. Gán bộ đề vào user_decks (nếu có danh sách đề)
    const resolvedDeckIds: string[] = [];
    const deckErrors: string[] = [];

    if (deckList.length > 0) {
      for (const dItem of deckList) {
        const cleanDeck = String(dItem).trim().replace(/^["']|["']$/g, '');
        if (!cleanDeck) continue;
        const deckData = await findDeckByIdOrTitle(supabase, cleanDeck);

        if (deckData) {
          resolvedDeckIds.push(deckData.id);
        } else {
          deckErrors.push(cleanDeck);
        }
      }

      if (resolvedDeckIds.length > 0) {
        const userDeckRows = resolvedDeckIds.map(deckId => ({
          user_id: userId,
          deck_id: deckId,
          expired_at: expireAt,
        }));
        await supabase.from('user_decks').upsert(userDeckRows, { onConflict: 'user_id,deck_id' });
      }
    }

    results.push({
      email: cleanEmail,
      status: 'success',
      user_id: userId,
      message: deckErrors.length > 0
        ? `Thành công (nhưng không tìm thấy bộ đề: ${deckErrors.join(', ')})`
        : (existingUser ? 'Cập nhật tài khoản thành công' : 'Tạo mới tài khoản thành công'),
    });
  }

  return res.status(200).json({ results });
});

// POST /admin/import/decks
router.post('/admin/import/decks', validate({ body: adminImportDecksSchema }), async (req: Request, res: Response) => {
  const body = req.body;
  const rows = Array.isArray(body) ? body : [body];
  const supabase = getAdminClient();
  const results = [];

  for (const row of rows) {
    const rawDeckId = typeof row.id === 'string' ? row.id.trim() : (row.id ? String(row.id).trim() : '');
    const userList = parseStringArray(row.user);
    const expireAt = parseDateToISO(row.expire_at);

    if (!rawDeckId) {
      results.push({ id: 'N/A', status: 'error', error: 'Thiếu Deck ID' });
      continue;
    }

    const deck = await findDeckByIdOrTitle(supabase, rawDeckId);

    if (!deck) {
      results.push({ id: rawDeckId, status: 'error', error: 'Bộ đề không tồn tại' });
      continue;
    }

    const resolvedUserIds: string[] = [];
    const userErrors: string[] = [];
    for (const uItem of userList) {
      const cleanItem = String(uItem).trim().replace(/^["']|["']$/g, '');
      if (!cleanItem) continue;
      const uData = await findUserByIdOrEmail(supabase, cleanItem);
      if (uData) resolvedUserIds.push(uData.id);
      else userErrors.push(uItem);
    }

    if (userErrors.length > 0) {
      results.push({
        id: rawDeckId,
        status: 'error',
        error: `User không tìm thấy: ${userErrors.join(', ')}`,
      });
      continue;
    }

    if (resolvedUserIds.length > 0) {
      const userDeckRows = resolvedUserIds.map(userId => ({
        user_id: userId,
        deck_id: deck.id,
        expired_at: expireAt,
      }));
      await supabase.from('user_decks').upsert(userDeckRows, { onConflict: 'user_id,deck_id' });
    }

    results.push({
      id: rawDeckId,
      status: 'success',
      users_count: resolvedUserIds.length,
      message: `Đã gán ${resolvedUserIds.length} người dùng vào bộ đề`,
    });
  }

  return res.status(200).json({ results });
});

// POST /admin/import/groups
router.post('/admin/import/groups', validate({ body: adminImportGroupsSchema }), async (req: Request, res: Response) => {
  const body = req.body;
  const rows = Array.isArray(body) ? body : [body];
  const supabase = getAdminClient();
  const results = [];

  for (const row of rows) {
    const rawGroupId = typeof row.id === 'string' ? row.id.trim() : (row.id ? String(row.id).trim() : '');
    const userList = parseStringArray(row.users);
    const deckList = parseStringArray(row.decks);
    const expireAt = parseDateToISO(row.expire_at);
    const assignAll = String(row.assign_all).toLowerCase() === 'true';

    if (!rawGroupId) {
      results.push({ id: 'N/A', status: 'error', error: 'Thiếu Group ID' });
      continue;
    }

    const group = await findGroupByIdOrName(supabase, rawGroupId);

    if (!group) {
      results.push({ id: rawGroupId, status: 'error', error: 'Nhóm không tồn tại' });
      continue;
    }

    const actualGroupId = group.id;

    const resolvedUserIds: string[] = [];
    const userErrors: string[] = [];
    for (const uItem of userList) {
      const cleanItem = String(uItem).trim().replace(/^["']|["']$/g, '');
      if (!cleanItem) continue;
      const uData = await findUserByIdOrEmail(supabase, cleanItem);
      if (uData) resolvedUserIds.push(uData.id);
      else userErrors.push(uItem);
    }

    const resolvedDeckIds: string[] = [];
    const deckErrors: string[] = [];
    for (const dItem of deckList) {
      const cleanDeck = String(dItem).trim().replace(/^["']|["']$/g, '');
      if (!cleanDeck) continue;
      const dData = await findDeckByIdOrTitle(supabase, cleanDeck);
      if (dData) resolvedDeckIds.push(dData.id);
      else deckErrors.push(dItem);
    }

    if (userErrors.length > 0 || deckErrors.length > 0) {
      const errParts = [];
      if (userErrors.length > 0) errParts.push(`User không tìm thấy: ${userErrors.join(', ')}`);
      if (deckErrors.length > 0) errParts.push(`Bộ đề không tìm thấy: ${deckErrors.join(', ')}`);
      results.push({ id: rawGroupId, status: 'error', error: errParts.join(' | ') });
      continue;
    }

    if (resolvedUserIds.length > 0) {
      const groupUserRows = resolvedUserIds.map(uId => ({
        group_id: actualGroupId,
        user_id: uId,
      }));
      await supabase.from('group_users').upsert(groupUserRows, { onConflict: 'group_id,user_id' });
    }

    if (resolvedDeckIds.length > 0) {
      const groupDeckRows = resolvedDeckIds.map(dId => ({
        group_id: actualGroupId,
        deck_id: dId,
        expired_at: expireAt,
      }));
      await supabase.from('group_decks').upsert(groupDeckRows, { onConflict: 'group_id,deck_id' });
    }

    if (assignAll && resolvedUserIds.length > 0 && resolvedDeckIds.length > 0) {
      const userDeckRows: any[] = [];
      resolvedUserIds.forEach(uId => {
        resolvedDeckIds.forEach(dId => {
          userDeckRows.push({
            user_id: uId,
            deck_id: dId,
            expired_at: expireAt,
          });
        });
      });
      await supabase.from('user_decks').upsert(userDeckRows, { onConflict: 'user_id,deck_id' });
    }

    results.push({
      id: rawGroupId,
      status: 'success',
      users_count: resolvedUserIds.length,
      decks_count: resolvedDeckIds.length,
      message: `Đã cập nhật ${resolvedUserIds.length} users và ${resolvedDeckIds.length} decks`,
    });
  }

  return res.status(200).json({ results });
});

// ─── EXPORT ──────────────────────────────────────────────────────────────────

// GET /admin/export
router.get('/admin/export', exportLimiter, validate({ query: adminExportQuerySchema }), async (req: Request, res: Response) => {
  const type = req.query.type as string;
  const format = (req.query.format as string) ?? 'json_full';
  const subtype = (req.query.subtype as string) ?? 'all';
  const supabase = getAdminClient();

  if (type === 'emails') {
    const [{ data: usersData }, { data: groupsData }] = await Promise.all([
      supabase
        .from('users')
        .select('id, email, role, created_at')
        .order('created_at', { ascending: false }),
      supabase
        .from('groups')
        .select('id, name, created_at, group_users(users(email))')
        .order('created_at', { ascending: false }),
    ]);

    const users = (usersData ?? []).map((u: any) => ({
      id: u.id,
      email: u.email,
      role: u.role,
      created_at: u.created_at,
    }));
    const allEmails = users.map((u: any) => u.email).filter(Boolean);

    const groups = (groupsData ?? []).map((g: any) => {
      const emails = (g.group_users ?? [])
        .map((gu: any) => gu.users?.email)
        .filter((em: any): em is string => Boolean(em));
      return {
        id: g.id,
        name: g.name,
        created_at: g.created_at,
        user_count: emails.length,
        emails,
      };
    });

    if (format === 'csv') {
      if (subtype === 'by_group') {
        const rows = groups.map((g: any) => ({
          id: g.id,
          name: g.name,
          user_count: g.user_count,
          emails: g.emails.join(', '),
          created_at: g.created_at,
        }));
        const csv = jsonToCsv(rows, ['id', 'name', 'user_count', 'emails', 'created_at']);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="emails_by_group.csv"');
        return res.send('\ufeff' + csv);
      }

      const csv = jsonToCsv(users, ['id', 'email', 'role', 'created_at']);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="emails_all.csv"');
      return res.send('\ufeff' + csv);
    }

    if (format === 'xlsx') {
      if (subtype === 'by_group') {
        const rows = groups.map((g: any) => ({
          id: g.id,
          name: g.name,
          user_count: g.user_count,
          emails: g.emails.join(', '),
          created_at: g.created_at,
        }));
        return sendXlsx(res, rows, 'emails_by_group');
      }
      return sendXlsx(res, users, 'emails_all');
    }

    if (format === 'json_mini') {
      return res.status(200).json(
        subtype === 'by_group'
          ? groups.map((g: any) => ({ id: g.id, name: g.name, emails: g.emails }))
          : allEmails
      );
    }

    return res.status(200).json({
      all_emails: allEmails,
      users,
      groups,
    });
  }

  if (type === 'groups') {
    const { data: groups } = await supabase
      .from('groups')
      .select(
        '*, group_users(user_id, is_subadmin, users(email, created_at)), group_decks(deck_id, decks(title, access_level))'
      )
      .order('created_at', { ascending: false });

    const userIds = Array.from(
      new Set(groups?.flatMap((g: any) => g.group_users.map((gu: any) => gu.user_id)) ?? [])
    );
    const { data: allUserDecks } = userIds.length > 0
      ? await supabase
          .from('user_decks')
          .select('user_id, deck_id')
          .in('user_id', userIds)
      : { data: [] };

    const exportData = (groups ?? []).map((g: any) => {
      const users = g.group_users.map((gu: any) => {
        const uDecks = (allUserDecks ?? [])
          .filter((ud: any) => ud.user_id === gu.user_id)
          .map((ud: any) => ud.deck_id);
        return {
          email: gu.users?.email,
          role: gu.is_subadmin ? 'SUBADMIN' : 'USER',
          created_at: gu.users?.created_at,
          decks: uDecks,
        };
      });

      const decks = g.group_decks.map((gd: any) => ({
        id: gd.deck_id,
        name: gd.decks?.title,
        access_level: gd.decks?.access_level,
      }));

      return {
        id: g.id,
        name: g.name,
        created_at: g.created_at,
        users,
        decks,
        user_emails: users.map((u: any) => u.email).join(', '),
        deck_titles: decks.map((d: any) => d.name).join(', '),
      };
    });

    if (format === 'csv') {
      const csv = jsonToCsv(exportData, ['id', 'name', 'user_emails', 'deck_titles', 'created_at']);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="groups.csv"');
      return res.send('\ufeff' + csv);
    }

    if (format === 'xlsx') {
      return sendXlsx(res, exportData, 'groups');
    }

    if (format === 'json_mini') {
      return res.status(200).json(
        exportData.map((g: any) => ({
          id: g.id,
          name: g.name,
          users: g.users.map((u: any) => u.email),
          decks: g.decks.map((d: any) => ({ id: d.id, name: d.name })),
        }))
      );
    }

    return res.status(200).json(exportData);
  }

  if (type === 'decks') {
    const { data: decks } = await supabase
      .from('decks')
      .select('*')
      .order('created_at', { ascending: false });

    if (format === 'csv') {
      const csv = jsonToCsv(decks ?? [], [
        'id',
        'title',
        'description',
        'level',
        'level_min',
        'level_max',
        'access_level',
        'created_at',
      ]);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="decks.csv"');
      return res.send('\ufeff' + csv);
    }

    if (format === 'xlsx') {
      return sendXlsx(res, decks ?? [], 'decks');
    }

    if (format === 'json_mini') {
      return res.status(200).json(
        (decks ?? []).map((d: any) => ({
          id: d.id,
          title: d.title,
        }))
      );
    }

    return res.status(200).json(decks);
  }

  if (type === 'users') {
    const { data: users } = await supabase
      .from('users')
      .select(
        '*, user_decks(deck_id, expired_at, decks(title)), user_devices(device_id, device_name, ip_address, last_seen)'
      )
      .order('created_at', { ascending: false });

    const exportData = (users ?? []).map((u: any) => {
      const decks = (u.user_decks ?? []).map((ud: any) => ({
        id: ud.deck_id,
        name: ud.decks?.title,
        expire_at: ud.expired_at,
      }));

      const devices = (u.user_devices ?? []).map((dv: any) => ({
        id: dv.device_id,
        name: dv.device_name,
        ip: dv.ip_address,
        last_seen: dv.last_seen,
      }));

      return {
        id: u.id,
        email: u.email,
        role: u.role,
        max_device: u.max_devices,
        decks,
        devices,
        deck_ids_str: decks.map((d: any) => `"${d.id}"`).join(', '),
        device_names: devices.map((d: any) => d.name).join(', '),
      };
    });

    if (format === 'csv') {
      const csv = jsonToCsv(exportData, [
        'id',
        'email',
        'role',
        'max_device',
        'deck_ids_str',
        'device_names',
      ]);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="users.csv"');
      return res.send('\ufeff' + csv);
    }

    if (format === 'xlsx') {
      return sendXlsx(res, exportData, 'users');
    }

    if (format === 'json_mini') {
      return res.status(200).json(
        exportData.map((u: any) => ({
          id: u.id,
          email: u.email,
          role: u.role,
        }))
      );
    }

    return res.status(200).json(exportData);
  }

  return res.status(400).json({ error: 'type required (users, decks, groups, or emails)' });
});

// ─── STATS & ANALYTICS ────────────────────────────────────────────────────────

// GET /admin/stats - Quick stats overview for admin dashboard
router.get('/admin/stats', async (_req: Request, res: Response) => {
  const admin = getAdminClient();

  const [
    { count: totalUsers },
    { count: totalDecks },
    { data: progressData },
  ] = await Promise.all([
    admin.from('users').select('*', { count: 'exact', head: true }),
    admin.from('decks').select('*', { count: 'exact', head: true }),
    admin.from('user_decks').select('progress_percent'),
  ]);

  const avgProgress = progressData?.length
    ? Math.round(progressData.reduce((s: number, r: any) => s + (r.progress_percent || 0), 0) / progressData.length)
    : 0;

  const { data: recentUsers } = await admin
    .from('users')
    .select('id, email, role, created_at')
    .order('created_at', { ascending: false })
    .limit(5);

  return res.status(200).json({
    totalUsers: totalUsers ?? 0,
    totalDecks: totalDecks ?? 0,
    avgProgress,
    totalAssignments: progressData?.length ?? 0,
    recentUsers: recentUsers ?? [],
  });
});

// GET /admin/analytics
router.get('/admin/analytics', async (_req: Request, res: Response) => {
  const admin = getAdminClient();

  const [
    { count: totalUsers },
    { count: totalDecks },
    { data: deckStats },
    { data: progressStats },
  ] = await Promise.all([
    admin.from('users').select('*', { count: 'exact', head: true }),
    admin.from('decks').select('*', { count: 'exact', head: true }),
    admin
      .from('user_decks')
      .select('deck_id, deck:decks(title), progress_percent, learned_count')
      .order('deck_id'),
    admin.from('user_decks').select('progress_percent'),
  ]);

  const avgProgress = progressStats?.length
    ? Math.round(
        progressStats.reduce((s: number, r: any) => s + (r.progress_percent || 0), 0) /
          progressStats.length
      )
    : 0;

  const deckMap: Record<
    string,
    { title: string; count: number; userCount: number; totalLearned: number; avgProgress: number; totalProgress: number }
  > = {};
  (deckStats ?? []).forEach((r: any) => {
    const id = r.deck_id;
    if (!deckMap[id]) {
      deckMap[id] = {
        title: r.deck?.title ?? id,
        count: 0,
        userCount: 0,
        totalLearned: 0,
        avgProgress: 0,
        totalProgress: 0,
      };
    }
    deckMap[id].count++;
    deckMap[id].userCount++;
    deckMap[id].totalLearned += r.learned_count || 0;
    deckMap[id].totalProgress += r.progress_percent || 0;
  });

  const popularDecks = Object.values(deckMap)
    .map(d => ({ ...d, avgProgress: d.count ? Math.round(d.totalProgress / d.count) : 0 }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const { data: streakData } = await admin
    .from('user_decks')
    .select('streak')
    .order('streak', { ascending: false })
    .limit(1);

  const maxStreak = (streakData?.[0] as any)?.streak ?? 0;

  return res.status(200).json({ totalUsers, totalDecks, avgProgress, maxStreak, popularDecks });
});

// ─── APP SETTINGS ────────────────────────────────────────────────────────────

// GET /admin/app-settings
router.get('/admin/app-settings', async (_req: Request, res: Response) => {
  const supabase = getAdminClient();
  const { data: settings, error } = await supabase
    .from('app_settings')
    .select('key, value')
    .eq('key', 'global_max_devices')
    .single();

  if (error && error.code !== 'PGRST116') {
    return res.status(500).json({ error: error.message });
  }

  return res.status(200).json({ global_max_devices: settings?.value || '3' });
});

// PATCH /admin/app-settings
const adminPatchAppSettingsHandler = async (req: Request, res: Response) => {
  const { global_max_devices } = req.body;
  if (!global_max_devices) {
    return res.status(400).json({ error: 'Missing value' });
  }

  const supabase = getAdminClient();
  const { error } = await supabase.from('app_settings').upsert(
    {
      key: 'global_max_devices',
      value: global_max_devices.toString(),
    },
    { onConflict: 'key' }
  );

  if (error) return res.status(500).json({ error: error.message });
  return res.status(200).json({ success: true });
};
router.patch('/admin/app-settings', validate({ body: adminAppSettingsSchema }), adminPatchAppSettingsHandler);
router.put('/admin/app-settings', validate({ body: adminAppSettingsSchema }), adminPatchAppSettingsHandler);

export default router;
