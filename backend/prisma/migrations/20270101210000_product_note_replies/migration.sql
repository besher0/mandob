CREATE TABLE "ProductManagerNoteReply" (
    "noteId" TEXT NOT NULL,
    "managerId" TEXT NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProductManagerNoteReply_pkey" PRIMARY KEY ("noteId"),
    CONSTRAINT "ProductManagerNoteReply_noteId_fkey" FOREIGN KEY ("noteId")
      REFERENCES "ProductManagerNote"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
