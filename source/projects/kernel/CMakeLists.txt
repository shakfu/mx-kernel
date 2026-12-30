

#############################################################
# DEPENDENCIES
#############################################################
# Everything is linked statically, so the external depends only on macOS and
# Max. Homebrew libraries would tie it to the build machine's macOS version.

# The vendored copy. Imported, so xeus's install rules do not try to export it.
add_library(nlohmann_json INTERFACE IMPORTED GLOBAL)
set_target_properties(nlohmann_json PROPERTIES
    INTERFACE_INCLUDE_DIRECTORIES "${CMAKE_CURRENT_SOURCE_DIR}/thirdparty/json/include")
add_library(nlohmann_json::nlohmann_json ALIAS nlohmann_json)

include(FetchContent)
if (POLICY CMP0135)
    cmake_policy(SET CMP0135 NEW)
endif ()
FetchContent_Declare(libzmq
    URL https://github.com/zeromq/libzmq/releases/download/v4.3.5/zeromq-4.3.5.tar.gz
    URL_HASH SHA256=6653ef5910f17954861fe72332e68b03ca6e4d9c7160eb3a8de5a5a913bfab43)
# Header only. The nonexistent SOURCE_SUBDIR skips its CMakeLists.txt, which
# looks for an installed libzmq.
FetchContent_Declare(cppzmq_source
    URL https://github.com/zeromq/cppzmq/archive/refs/tags/v4.11.0.tar.gz
    URL_HASH SHA256=0fff4ff311a7c88fdb76fceefba0e180232d56984f577db371d505e4d4c91afd
    SOURCE_SUBDIR none)

# A function, so BUILD_TESTS and the rest do not leak into this project.
function(add_zeromq)
    set(CMAKE_POLICY_DEFAULT_CMP0077 NEW) # let these override option()
    foreach (feature BUILD_SHARED BUILD_TESTS WITH_PERF_TOOL WITH_DOCS WITH_LIBSODIUM
                     ENABLE_CURVE ENABLE_DRAFTS ENABLE_WS ENABLE_CPACK ENABLE_PRECOMPILED)
        set(${feature} OFF)
    endforeach ()
    set(BUILD_STATIC ON)
    FetchContent_MakeAvailable(libzmq cppzmq_source)

    add_library(cppzmq INTERFACE IMPORTED GLOBAL)
    set_target_properties(cppzmq PROPERTIES
        INTERFACE_INCLUDE_DIRECTORIES "${cppzmq_source_SOURCE_DIR}"
        INTERFACE_LINK_LIBRARIES libzmq-static)
endfunction()
add_zeromq()

set(XEUS_ZMQ_BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)

# Build xeus first
add_subdirectory(thirdparty/xeus)

# Make xeus include directories available to xeus-zmq
set(xeus_INCLUDE_DIR ${CMAKE_CURRENT_SOURCE_DIR}/thirdparty/xeus/include)
include_directories(${xeus_INCLUDE_DIR})

# Create an alias so xeus-zmq can find xeus-static as xeus
add_library(xeus ALIAS xeus-static)

add_subdirectory(thirdparty/xeus-zmq)

include(${CMAKE_CURRENT_SOURCE_DIR}/../../max-sdk-base/script/max-pretarget.cmake)

#############################################################
# MAX EXTERNAL
#############################################################

include_directories(
	"${MAX_SDK_INCLUDES}"
	"${MAX_SDK_MSP_INCLUDES}"
	"${MAX_SDK_JIT_INCLUDES}"
	"${CMAKE_CURRENT_SOURCE_DIR}/thirdparty/json/include"
)

set(PROJECT_SRC
    external.cpp
    connection.cpp
    interpreter.cpp
    types.cpp
    connection.h
    interpreter.h
    message_queue.h
    types.h
    version.h
)

add_library(
	${PROJECT_NAME}
	MODULE
	${PROJECT_SRC}
)


target_link_libraries(
	${PROJECT_NAME}
	PRIVATE
	xeus-static
	xeus-zmq-static
)


target_include_directories(${PROJECT_NAME} PRIVATE
	${CMAKE_CURRENT_SOURCE_DIR}/thirdparty/xeus/include
	${CMAKE_CURRENT_SOURCE_DIR}/thirdparty/xeus-zmq/include
)

include(${CMAKE_CURRENT_SOURCE_DIR}/../../max-sdk-base/script/max-posttarget.cmake)
