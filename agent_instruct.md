# Repository

foss42/apidash

# Repository Guidelines

No repository guideline text was found.

# Issue Summary

Title: Previewer fallback based on magic bytes

Description:
#### Tell us about the task you want to perform and are unable to do so because the feature is not available

When a file is served with the generic application/octet-stream MIME type, it indicates an unknown binary file. 
In this case, "sniff" the file's magic bytes (file signatures) - a unique sequence of bytes at the beginning of the file to identify its true format and select an appropriate previewer.

Labels: none
Assignees: none
Milestone: none

# Requirements

None explicitly identified.

# Acceptance Criteria

None explicitly identified.

# Maintainer Constraints

None explicitly identified.

# Files Likely To Modify

- contribution.md

# Things To Avoid

- #### Tell us about the task you want to perform and are unable to do so because the feature is not available
- Adding a simple if-else block for detecting the first sequence of the binary file to identify the MIME type and then routing it to appropriate previewer, should work without adding any external dependency.
- yes @hihry you are correct , simply identifying the first sequence of the binary can help fixing #1382 without adding any external dependency and just give me some more time . I'm working on the issue , this one is really an interesting issue appreciate @animator for looking into it.
- 1. using `lookupMimeType`  from **mime**, it will work with very small code changes but it would add mime to the direct dependency as right now what i found  in pubspec we're using   mime_dart v3 which doesn't provide  header-byte sniffing API and The `lookupMimeType` API is from mime package not **mime_dart** so just for 1 issue is it good to add a new dependency
- this allows us to find the exact seq of bytes without string allocation and even without risking errors like _index out of bound_
- I think lookupMimeType from mime, we are adding external dependency and contribution.md explicitly mention not to use external packages as such, also it has it's own fallbacks like it has minimum coverage over different types of file formats and specially designed for file extension.
- Instead of fixing this at the widget layer (which would only solve it for one widget and require duplicating the same logic for every other viewer), we resolve the MIME type once — right when the HTTP response comes in — so every consumer downstream inherits the correct type automatically without touching any UI code. I will pull up a PR in due time to demonstrate what I am trying to say.
- @hihry  the header  in the model is the source of truth. Sniffing in the networking layer creates an inconsistency where the computed mediaType property no longer accurately represents exactly what the server sent in the headers.Also , UI layer involves simpler implmentation

# Suggested Implementation

- Keep changes localized.
- Respect maintainer comments.
- Do not modify unrelated files.
- Do not add dependencies unless explicitly requested.
- Stay within repository conventions.

Areas of likely focus:
- Review the issue description and maintainer comments for an implementation direction.

# Conversation Summary

#### Tell us about the task you want to perform and are unable to do so because the feature is not available

When a file is served with the generic application/octet-stream MIME type, it indicates an unknown binary file. In this case, "sniff" the file's magic bytes (file signatures) - a unique sequence of bytes at the beginning of the file to identify its true format and select an appropriate previewer. Adding a simple if-else block for detecting the first sequence of the binary file to identify the MIME type and then routing it to appropriate previewer, should work without adding any external dependency. yes @hihry you are correct , simply identifying the first sequence of the binary can help fixing #1382 without adding any external dependency and just give me some more time . I'm working on the issue , this one is really an interesting issue appreciate @animator for looking into it. So , I found two best methods and they are-

1.
