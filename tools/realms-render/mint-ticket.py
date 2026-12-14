#!/usr/bin/env python3
"""Operator-only utility. Never run this on the game server or in the launcher."""
import argparse
import re
import secrets


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project')
    parser.add_argument('region', help='S3 region shown in your Supabase dashboard')
    parser.add_argument('realm', help='lowercase realm ID such as world-a')
    parser.add_argument('--restore', metavar='CHECKPOINT', help='existing filename without .tar.gz')
    parser.add_argument('--expires', type=int, default=3600)
    args = parser.parse_args()
    if (not re.fullmatch(r'[a-z0-9]{1,32}', args.project)
            or not re.fullmatch(r'[a-z0-9-]{1,32}', args.realm)
            or (args.restore and not re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', args.restore))
            or not 60 <= args.expires <= 86400):
        parser.error('invalid project, realm, checkpoint, or expiry')
    import boto3
    from botocore.config import Config
    storage = boto3.client('s3', endpoint_url=f'https://{args.project}.storage.supabase.co/storage/v1/s3',
                           region_name=args.region, config=Config(signature_version='s3v4', s3={'addressing_style': 'path'}))
    bucket = 'forgejs-render-realms'
    next_name = secrets.token_hex(16)
    print(f'REALMS_SLOT_MODE={"restore" if args.restore else "new"}')
    print(f'REALMS_STORAGE_PROJECT={args.project}')
    print(f'REALMS_SLOT_WORLD={args.realm}')
    if args.restore:
        get = storage.generate_presigned_url('get_object', Params={'Bucket': bucket, 'Key': f'{args.realm}/{args.restore}.tar.gz'}, ExpiresIn=args.expires)
        print('REALMS_CHECKPOINT_GET=' + get)
    put = storage.generate_presigned_url('put_object', Params={'Bucket': bucket, 'Key': f'{args.realm}/{next_name}.tar.gz', 'ContentType': 'application/gzip'}, ExpiresIn=args.expires)
    print('REALMS_CHECKPOINT_PUT=' + put)
    print(f'# New checkpoint ID: {next_name}. Keep the URLs private.')


if __name__ == '__main__':
    main()
