import struct
import stat
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from mia_worker import credential_permissions

UID=997
UNDEF=0xffffffff
DIRECTORY="/run/credentials/mia-worker.service"
ENTRIES=[(1,4,UNDEF),(2,4,UID),(4,0,UNDEF),(16,4,UNDEF),(32,0,UNDEF)]
def acl(entries=ENTRIES,version=2):
    return struct.pack("<I",version)+b"".join(struct.pack("<HHI",*e) for e in entries)

class CredentialTests(unittest.TestCase):
    def check(self,mode=0o440,uid=0,gid=0,value=None,directory=DIRECTORY):
        with patch("mia_worker.os.fstat",return_value=SimpleNamespace(st_mode=stat.S_IFREG|mode,st_uid=uid,st_gid=gid)),patch("mia_worker.os.geteuid",return_value=UID),patch("mia_worker.os.getxattr",return_value=acl() if value is None else value):
            return credential_permissions(7,directory)
    def test_protected_systemd_named_user_acl(self):
        self.assertTrue(self.check())
    def test_owner_only_unchanged(self):
        self.assertTrue(self.check(mode=0o400))
        self.assertTrue(self.check(mode=0o600))
    def test_ordinary_group_read_not_allowed(self):
        self.assertFalse(self.check(value=b""))
        self.assertFalse(self.check(value=acl([(1,4,UNDEF),(4,4,UNDEF),(32,0,UNDEF)])))
    def test_wrong_identity_or_extra_read_denied(self):
        self.assertFalse(self.check(value=acl([(1,4,UNDEF),(2,4,998),(4,0,UNDEF),(16,4,UNDEF),(32,0,UNDEF)])))
        self.assertFalse(self.check(value=acl(ENTRIES+[(2,4,998)])))
        self.assertFalse(self.check(value=acl([(1,4,UNDEF),(2,4,UID),(4,4,UNDEF),(16,4,UNDEF),(32,0,UNDEF)])))
    def test_other_write_owner_and_path(self):
        self.assertFalse(self.check(mode=0o444))
        self.assertFalse(self.check(mode=0o460))
        self.assertFalse(self.check(mode=0o640))
        self.assertFalse(self.check(uid=UID))
        self.assertFalse(self.check(gid=UID))
        self.assertFalse(self.check(directory="/tmp/credentials"))
    def test_malformed_acl(self):
        self.assertFalse(self.check(value=acl(version=3)))
        self.assertFalse(self.check(value=acl()[:-1]))
        self.assertFalse(self.check(value=acl(ENTRIES+[ENTRIES[-1]])))
    def test_xattr_missing(self):
        with patch("mia_worker.os.fstat",return_value=SimpleNamespace(st_mode=stat.S_IFREG|0o440,st_uid=0,st_gid=0)),patch("mia_worker.os.geteuid",return_value=UID),patch("mia_worker.os.getxattr",side_effect=OSError):
            self.assertFalse(credential_permissions(7,DIRECTORY))

if __name__=="__main__":unittest.main()
