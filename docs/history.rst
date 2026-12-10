History
=======

.. help-id:: malachite.dialog.restore-version

While Malachite runs, a version of the hub is made once its files have been still for two minutes: a burst
of edits is one version, not one per keystroke. A version is also made at once when you switch to another
note or save explicitly, and when you Restore: what was not a version yet becomes one before the old one
comes back, and the restore is a version too. Changes made while it is closed become one version
("Changes while Malachite was closed") the next time it opens.
History shows the versions, newest first; Restore brings back one file, a folder or the whole hub, and
keeps the current one too. A note's versions are in the Links panel (:doc:`notes`, Links, backlinks and versions):
**Restore** on one asks first, then brings the note back as it was then; the current version stays in its versions.

The hub's ``keep`` setting (``90d``, ``1y`` or ``always``) applies to the trash (:doc:`notes`, The trash);
for versions it is not applied yet: today every version is kept.

Underneath it is Git, kept outside the hub (``$PAPERBOAT_HOME/hubs/<id>/git/``), and the history
travels with the hub as one file per machine (``.malachite/history/<machine>.bundle``). There is no
Git folder inside a hub.

The hub's activity log is the Log page (:doc:`notes`, The activity log); a sealed note is in :doc:`notes`,
Properties and sealing.

.. note:: Not written yet: the History pane.
