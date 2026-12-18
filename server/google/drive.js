import { google } from 'googleapis';
import { oauth } from './auth.js';

const drive = () => google.drive({ version: 'v3', auth: oauth });

export async function findPublicFiles({ max = 20 } = {}) {
    const { data } = await drive().files.list({
        q: "trashed = false and (visibility = 'anyoneWithLink' or visibility = 'anyoneCanFind')",
        pageSize: max,
        fields: 'files(id,name,mimeType,modifiedTime,owners(emailAddress),webViewLink)',
    });
    return data.files ?? [];
}

export async function listPermissions({ fileId }) {
    const { data } = await drive().permissions.list({
        fileId,
        fields: 'permissions(id,type,role,emailAddress,domain)',
    });
    return { fileId, permissions: data.permissions ?? [] };
}

export async function getFileSummary({ fileId }) {
    const [{ data }, { permissions }] = await Promise.all([
        drive().files.get({ fileId, fields: 'name,mimeType,owners(emailAddress)' }),
        listPermissions({ fileId }),
    ]);
    return {
        name: data.name,
        mimeType: data.mimeType,
        owner: data.owners?.[0]?.emailAddress,
        publicRoles: permissions.filter((p) => p.type === 'anyone').map((p) => p.role),
    };
}

export async function revokePublicAccess({ fileId }) {
    const api = drive();
    const { permissions } = await listPermissions({ fileId });
    const open = permissions.filter((p) => p.type === 'anyone');
    await Promise.all(open.map((p) => api.permissions.delete({ fileId, permissionId: p.id })));
    return { fileId, status: 'public_access_revoked', removed: open.length };
}